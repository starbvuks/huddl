// Huddl for Mac: one window onto the room, with real menus, shortcuts, notifications and file drops.
// The conversation itself runs in the background service, so closing this window never cuts anyone off.
import AppKit
import Carbon.HIToolbox
import UserNotifications
import WebKit

let port = ProcessInfo.processInfo.environment["IDEA_ROOM_PORT"] ?? "4749"
let home = URL(string: "http://127.0.0.1:\(port)/")!

final class RoomView: WKWebView {
    var onFiles: (([String]) -> Void)?, lastDown: NSEvent?
    override func mouseDown(with e: NSEvent) { lastDown = e; super.mouseDown(with: e) }
    private func paths(_ i: NSDraggingInfo) -> [String] { (i.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []).map(\.path) }
    override func draggingEntered(_ i: NSDraggingInfo) -> NSDragOperation { paths(i).isEmpty ? super.draggingEntered(i) : .copy }
    override func draggingUpdated(_ i: NSDraggingInfo) -> NSDragOperation { paths(i).isEmpty ? super.draggingUpdated(i) : .copy }
    override func prepareForDragOperation(_ i: NSDraggingInfo) -> Bool { paths(i).isEmpty ? super.prepareForDragOperation(i) : true }
    override func performDragOperation(_ i: NSDraggingInfo) -> Bool { let p = paths(i); if p.isEmpty { return super.performDragOperation(i) }; onFiles?(p); return true }
}
final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, WKDownloadDelegate, UNUserNotificationCenterDelegate {
    var window: NSWindow!, web: RoomView!, tries = 0, hotKey: EventHotKeyRef?

    // An Enter that another program made while the user is typing would send half a message. It is left out, and the user hears which program it was.
    private var typed: TimeInterval = 0
    func odd(_ e: NSEvent) -> NSEvent? {
        let from = pid_t(e.cgEvent?.getIntegerValueField(.eventSourceUnixProcessID) ?? 0); if from == 0 || from == getpid() { typed = e.timestamp; return e }
        guard [36, 76].contains(e.keyCode), e.timestamp - typed < 1.5 else { return e }
        var b = [CChar](repeating: 0, count: 1024); let n = proc_name(from, &b, 1024), name = NSRunningApplication(processIdentifier: from)?.localizedName ?? (n > 0 ? String(cString: b) : "Another program")
        NSLog("Huddl left out an Enter made by %@ (%d)", name, from); call("oddEnter", [name]); return nil
    }
    func applicationDidFinishLaunching(_ n: Notification) {
        NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] e in self == nil ? e : self!.odd(e) }
        let config = WKWebViewConfiguration()
        config.userContentController.add(self, name: "room")
        web = RoomView(frame: .zero, configuration: config)
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil, queue: .main) { [weak self] _ in self?.solid() }
        web.navigationDelegate = self; web.uiDelegate = self; web.allowsMagnification = false
        web.setValue(false, forKey: "drawsBackground")
        web.onFiles = { [weak self] p in self?.call("files", p) }

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 860), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.title = "Huddl"; window.titleVisibility = .hidden; window.titlebarAppearsTransparent = true
        window.isReleasedWhenClosed = false; window.minSize = NSSize(width: 420, height: 480); window.delegate = self
        window.backgroundColor = .windowBackgroundColor; window.collectionBehavior = [.fullScreenPrimary]
        dress()
        let box = NSView(); window.contentView = box
        let glass = NSVisualEffectView(); glass.material = .sidebar; glass.blendingMode = .behindWindow; glass.state = .followsWindowActiveState // shows through the sidebar
        for v in [glass, web!] as [NSView] { v.translatesAutoresizingMaskIntoConstraints = false; box.addSubview(v) }
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: box.topAnchor), web.bottomAnchor.constraint(equalTo: box.bottomAnchor), web.leadingAnchor.constraint(equalTo: box.leadingAnchor), web.trailingAnchor.constraint(equalTo: box.trailingAnchor),
            glass.topAnchor.constraint(equalTo: box.topAnchor), glass.bottomAnchor.constraint(equalTo: box.bottomAnchor), glass.leadingAnchor.constraint(equalTo: box.leadingAnchor), glass.trailingAnchor.constraint(equalTo: box.trailingAnchor)])
        window.center(); window.setFrameAutosaveName("Room"); menus(); registerHotKey()
        window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
        UNUserNotificationCenter.current().delegate = self
        connect()
    }

    // MARK: the service
    func connect() {
        var r = URLRequest(url: home, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 2); r.httpMethod = "GET"
        URLSession.shared.dataTask(with: r) { _, reply, _ in DispatchQueue.main.async {
            if (reply as? HTTPURLResponse)?.statusCode == 200 { self.web.load(URLRequest(url: home)); return }
            if self.tries == 0 { self.startService() }
            self.tries += 1
            if self.tries < 30 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.connect() } } else { self.failed() }
        } }.resume()
    }
    func startService() {
        let plist = NSHomeDirectory() + "/Library/Application Support/idea-room/com.idea-room.workspace.plist", domain = "gui/\(getuid())"
        for args in [["bootstrap", domain, plist], ["kickstart", "\(domain)/com.idea-room.workspace"]] { let p = Process(); p.executableURL = URL(fileURLWithPath: "/bin/launchctl"); p.arguments = args; p.standardError = FileHandle.nullDevice; try? p.run(); p.waitUntilExit() }
    }
    func failed() {
        let a = NSAlert(); a.messageText = "The room didn't start"; a.informativeText = "Your conversations are safe. The details are in Library/Logs/idea-room/workspace/server.log."; a.addButton(withTitle: "Try Again"); a.addButton(withTitle: "Quit")
        if a.runModal() == .alertFirstButtonReturn { tries = 0; connect() } else { NSApp.terminate(nil) }
    }

    // MARK: page to app
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.host == "127.0.0.1", let d = m.body as? [String: Any], let kind = d["kind"] as? String else { return }
        switch kind {
        case "theme": window.appearance = d["follow"] as? Bool == true ? nil : NSAppearance(named: d["dark"] as? Bool == true ? .darkAqua : .aqua)
        case "drag": if let e = web.lastDown { window.performDrag(with: e) }
        case "zoom": window.performZoom(nil)
        case "files": let p = NSOpenPanel(); p.canChooseDirectories = true; p.allowsMultipleSelection = true; p.beginSheetModal(for: window) { if $0 == .OK { self.call("files", p.urls.map(\.path)) } }
        case "keys": if let m = d["map"] as? [String: String] { shortcuts(m) }
        case "badge": let n = d["n"] as? Int ?? 0; NSApp.dockTile.badgeLabel = n > 0 ? String(n) : nil
        case "top": window.level = d["on"] as? Bool == true ? .floating : .normal
        case "notify":
            let c = UNMutableNotificationContent(); c.title = d["title"] as? String ?? "Huddl"; c.body = d["body"] as? String ?? ""; c.sound = d["silent"] as? Bool == true ? nil : .default; c.userInfo = ["thread": d["thread"] as? String ?? ""]
            UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { ok, _ in if ok { UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: c, trigger: nil)) } }
        default: break
        }
    }
    func call(_ name: String, _ value: Any) { web.callAsyncJavaScript("window.room?.[name]?.(value)", arguments: ["name": name, "value": value], in: nil, in: .page) }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let id = r.notification.request.content.userInfo["thread"] as? String ?? ""
        DispatchQueue.main.async { self.reveal(); if !id.isEmpty { self.call("open", id) } }; done()
    }

    // MARK: links and saving
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url else { return decisionHandler(.cancel) }
        if a.shouldPerformDownload { return decisionHandler(.download) }
        if u.host == "127.0.0.1", u.port == home.port { return decisionHandler(u.path.hasSuffix("/export") ? .download : .allow) }
        // The preview: something running on this Mac, shown in a frame of its own.
        if let f = a.targetFrame, !f.isMainFrame, u.scheme == "http", ["127.0.0.1", "localhost"].contains(u.host ?? "") { return decisionHandler(.allow) }
        if ["http", "https"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) }
        decisionHandler(u.scheme == "about" ? .allow : .cancel)
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { if let u = a.request.url, ["http", "https"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) }; return nil }
    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let p = NSSavePanel(); p.nameFieldStringValue = suggestedFilename
        p.beginSheetModal(for: window) { ok in if ok == .OK, let u = p.url { try? FileManager.default.removeItem(at: u); completionHandler(u) } else { completionHandler(nil) } }
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { tries = 0; connect() }

    // MARK: window
    func reveal() { window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) }
    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { reveal(); return true }
    func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }
    // In full screen macOS turns the toolbar into a bar of its own that lies over the page for good. It is only there to centre the window buttons, so it goes for as long.
    func windowWillEnterFullScreen(_ n: Notification) { window.toolbar = nil }
    func windowWillExitFullScreen(_ n: Notification) { dress() }
    func windowDidFailToEnterFullScreen(_ w: NSWindow) { dress() }
    func windowDidBecomeKey(_ n: Notification) { if !window.styleMask.contains(.fullScreen) { dress() } }
    // The toolbar centres the window buttons on our 52pt header. macOS sometimes drops it on the way out of full screen, and they jump into the corner. So where they really are is what counts.
    func dress() {
        if window.toolbar != nil, let b = window.standardWindowButton(.closeButton), window.frame.height - b.convert(b.bounds, to: nil).midY > 22 { return }
        window.toolbar = nil; window.toolbar = NSToolbar(); window.toolbarStyle = .unified
    }
    func windowDidEnterFullScreen(_ n: Notification) { web.evaluateJavaScript("document.documentElement.classList.add('full')") }
    func windowDidExitFullScreen(_ n: Notification) { dress(); web.evaluateJavaScript("document.documentElement.classList.remove('full')") }
    func registerHotKey() {
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in DispatchQueue.main.async { let a = NSApp.delegate as! App; if NSApp.isActive && a.window.isKeyWindow { NSApp.hide(nil) } else { a.reveal() } }; return noErr }, 1, &spec, nil, nil)
        RegisterEventHotKey(UInt32(kVK_ANSI_I), UInt32(controlKey | optionKey), EventHotKeyID(signature: OSType(0x4944_4541), id: 1), GetApplicationEventTarget(), 0, &hotKey)
    }

    // Pages are not told about "Reduce transparency" here, so the app passes it on.
    func solid() { web.evaluateJavaScript("window.huddlSolid?.(\(NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency))") }
    // A page that comes up again looks the way it did: as large, and without the space for window buttons in full screen.
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { solid(); let z = UserDefaults.standard.double(forKey: "pageZoom"); scale(z > 0 ? CGFloat(z) : 1); if window.styleMask.contains(.fullScreen) { web.evaluateJavaScript("document.documentElement.classList.add('full')") } }
    // Without this every "choose a file" in the page does nothing at all.
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping @MainActor @Sendable ([URL]?) -> Void) {
        let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection; o.canChooseDirectories = p.allowsDirectories; o.canChooseFiles = true
        o.beginSheetModal(for: window) { done($0 == .OK ? o.urls : nil) }
    }

    // MARK: menus
    // The page keeps the shortcuts, and the menu shows whatever they are now.
    func shortcuts(_ map: [String: String]) {
        let named: [String: Int] = ["up": NSUpArrowFunctionKey, "down": NSDownArrowFunctionKey, "left": NSLeftArrowFunctionKey, "right": NSRightArrowFunctionKey, "home": NSHomeFunctionKey, "end": NSEndFunctionKey, "pageup": NSPageUpFunctionKey, "pagedown": NSPageDownFunctionKey, "delete": NSDeleteFunctionKey, "enter": 13, "space": 32, "tab": 9, "backspace": 8]
        for i in NSApp.mainMenu?.items.flatMap({ $0.submenu?.items ?? [] }) ?? [] where i.action == #selector(command) {
            guard let id = i.representedObject as? String else { continue }
            var parts = (map[id] ?? "").split(separator: "+").map(String.init), mask: NSEvent.ModifierFlags = []; let key = parts.popLast() ?? ""
            for p in parts { switch p { case "mod": mask.insert(.command); case "ctrl": mask.insert(.control); case "alt": mask.insert(.option); case "shift": mask.insert(.shift); default: break } }
            let code = named[key] ?? (key.count > 1 && key.hasPrefix("f") ? Int(key.dropFirst()).map { NSF1FunctionKey + $0 - 1 } : nil)
            i.keyEquivalent = code.flatMap { UnicodeScalar($0) }.map { String(Character($0)) } ?? key; i.keyEquivalentModifierMask = mask
        }
    }
    @objc func command(_ i: NSMenuItem) { reveal(); call("command", i.representedObject as! String) }
    @objc func reload() { tries = 0; connect() }
    @objc func zoom(_ i: NSMenuItem) { // what is open large takes it first, then the whole app
        let n = i.tag; web.evaluateJavaScript("window.huddlZoom?.(\(n)) === true") { [weak self] done, _ in guard let self, done as? Bool != true else { return }; self.scale(n == 0 ? 1 : min(1.8, max(0.7, ((self.web.pageZoom * 10).rounded() + CGFloat(n)) / 10))) }
    }
    // The window's own buttons keep their size, so the page has to know how much room they take in its own measure.
    func scale(_ z: CGFloat) { web.pageZoom = z; UserDefaults.standard.set(Double(z), forKey: "pageZoom"); web.evaluateJavaScript("document.documentElement.style.setProperty('--zoom', '\(z)')") }
    func menus() {
        let bar = NSMenu()
        func add(_ title: String, _ build: (NSMenu) -> Void) { let i = NSMenuItem(), m = NSMenu(title: title); build(m); i.submenu = m; bar.addItem(i); if title == "Window" { NSApp.windowsMenu = m } }
        func room(_ m: NSMenu, _ t: String, _ c: String, _ k: String) { let i = m.addItem(withTitle: t, action: #selector(command), keyEquivalent: k); i.representedObject = c; i.target = self }
        add("Huddl") { m in
            m.addItem(withTitle: "About Huddl", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: ""); m.addItem(.separator()); room(m, "Settings…", "settings", ","); m.addItem(.separator())
            m.addItem(withTitle: "Hide Huddl", action: #selector(NSApplication.hide), keyEquivalent: "h"); m.addItem(.separator()); m.addItem(withTitle: "Quit Huddl", action: #selector(NSApplication.terminate), keyEquivalent: "q")
        }
        add("File") { m in room(m, "New Thread", "new", "n"); room(m, "Search", "find", "k"); m.addItem(.separator()); m.addItem(withTitle: "Close Window", action: #selector(NSWindow.performClose), keyEquivalent: "w") }
        add("Edit") { m in
            m.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z"); m.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z"); m.addItem(.separator())
            m.addItem(withTitle: "Cut", action: #selector(NSText.cut), keyEquivalent: "x"); m.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c"); m.addItem(withTitle: "Paste", action: #selector(NSText.paste), keyEquivalent: "v"); m.addItem(withTitle: "Select All", action: #selector(NSText.selectAll), keyEquivalent: "a"); m.addItem(.separator()); room(m, "Find in This Thread", "within", "f")
        }
        add("Room") { m in room(m, "Stop Everyone", "stop", "."); m.addItem(.separator()); for (t, c, k) in [("Board", "board", "1"), ("Map", "map", "2"), ("People", "people", "3"), ("Activity", "activity", "4"), ("Side Chat", "asides", "5"), ("Recap", "recap", "6"), ("Files", "files", "7"), ("Canvas", "canvas", "8"), ("Code", "code", "9"), ("Terminal", "terminal", "")] { room(m, t, c, k) } }
        add("View") { m in
            room(m, "Show or Hide Threads", "side", "b"); room(m, "Show or Hide Room Panel", "panel", "j"); room(m, "Only the Conversation", "only", ""); m.addItem(.separator()); room(m, "Next Thread", "next", ""); room(m, "Previous Thread", "prev", ""); room(m, "Next That Needs You", "needs", ""); m.addItem(.separator())
            for (t, k, n) in [("Actual Size", "0", 0), ("Zoom In", "=", 1), ("Zoom Out", "-", -1)] { let i = m.addItem(withTitle: t, action: #selector(zoom), keyEquivalent: k); i.tag = n; i.target = self }
            m.addItem(.separator()); let r = m.addItem(withTitle: "Reload", action: #selector(reload), keyEquivalent: "r"); r.target = self
        }
        add("Window") { m in m.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize), keyEquivalent: "m"); m.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom), keyEquivalent: "") }
        NSApp.mainMenu = bar
    }
}
let app = NSApplication.shared, delegate = App()
app.delegate = delegate; app.setActivationPolicy(.regular); app.run()
