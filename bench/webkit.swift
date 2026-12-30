// The page in the web engine of the Mac app, and a meter for what processes use. One line of JSON in, one line out.
// The window lies behind all others, never takes the keyboard and has no icon in the Dock. `meter` as an argument leaves the window out.
import AppKit
import IOKit
import WebKit

struct Use { var cpu = 0.0, instructions = 0.0, wakes = 0.0, memory = 0.0, energy = 0.0, gpu = 0.0 }

// Processor time and instructions of one process. Instructions hardly move when the machine is busy with something else, time does.
func use(_ pid: pid_t, _ gpu: [pid_t: Double]) -> [String: Double]? {
    var info = rusage_info_v6()
    let ok = withUnsafeMutablePointer(to: &info) {
        $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V6, $0) }
    }
    guard ok == 0 else { return nil }
    var base = mach_timebase_info_data_t()
    mach_timebase_info(&base)
    let ms = { (t: UInt64) in Double(t) * Double(base.numer) / Double(base.denom) / 1e6 }
    return [
        "cpu": ms(info.ri_user_time + info.ri_system_time),
        "instructions": Double(info.ri_instructions) / 1e6,
        "wakes": Double(info.ri_pkg_idle_wkups + info.ri_interrupt_wkups),
        "memory": Double(info.ri_phys_footprint) / 1_048_576,
        "energy": Double(info.ri_energy_nj) / 1e6,
        "gpu": gpu[pid] ?? 0,
    ]
}
// Milliseconds on the graphics chip so far, by process, the way Activity Monitor knows them.
func graphics() -> [pid_t: Double] {
    var out: [pid_t: Double] = [:], found: io_iterator_t = 0
    guard IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching("IOAccelerator"), &found) == KERN_SUCCESS else { return out }
    defer { IOObjectRelease(found) }
    while case let chip = IOIteratorNext(found), chip != 0 {
        defer { IOObjectRelease(chip) }
        var kids: io_iterator_t = 0
        guard IORegistryEntryGetChildIterator(chip, kIOServicePlane, &kids) == KERN_SUCCESS else { continue }
        defer { IOObjectRelease(kids) }
        while case let kid = IOIteratorNext(kids), kid != 0 {
            defer { IOObjectRelease(kid) }
            let read = { (k: String) in IORegistryEntryCreateCFProperty(kid, k as CFString, kCFAllocatorDefault, 0)?.takeRetainedValue() }
            guard let by = read("IOUserClientCreator") as? String, let pid = by.split(whereSeparator: { " ,".contains($0) }).dropFirst().first.flatMap({ pid_t($0) }),
                let all = read("AppUsage") as? [[String: Any]] else { continue }
            out[pid, default: 0] += all.reduce(0) { $0 + (($1["accumulatedGPUTime"] as? NSNumber)?.doubleValue ?? 0) } / 1e6
        }
    }
    return out
}

final class Page: NSObject, WKNavigationDelegate {
    var window: NSWindow!, cover: NSWindow?, web: WKWebView!, loaded: (() -> Void)?, awake: NSObjectProtocol?
    init(w: Double, h: Double) {
        super.init()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        let at = (NSScreen.screens.first?.frame ?? .zero).origin
        window = NSWindow(contentRect: NSRect(x: at.x + 60, y: at.y + 60, width: w, height: h), styleMask: [.titled, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.isReleasedWhenClosed = false
        window.ignoresMouseEvents = true
        let box = NSView(), glass = NSVisualEffectView()
        glass.material = .sidebar
        glass.blendingMode = .behindWindow
        window.contentView = box
        for v in [glass, web!] as [NSView] {
            v.frame = box.bounds
            v.autoresizingMask = [.width, .height]
            box.addSubview(v)
        }
        seen("front")
    }
    // Behind other windows it would count as hidden. For the scenes with the window in front the engine is told not to look.
    func looking(_ on: Bool) {
        let s = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
        guard let m = web.method(for: s), web.responds(to: s) else { return }
        unsafeBitCast(m, to: (@convention(c) (AnyObject, Selector, Bool) -> Void).self)(web, s, on)
    }
    func seen(_ how: String) {
        cover?.orderOut(nil)
        cover = nil
        if let a = awake { ProcessInfo.processInfo.endActivity(a); awake = nil }
        switch how {
        case "hidden":
            looking(true)
            window.orderOut(nil)
        case "covered":
            looking(true)
            window.orderBack(nil)
            let c = NSWindow(contentRect: window.frame.insetBy(dx: -4, dy: -4), styleMask: .borderless, backing: .buffered, defer: false)
            c.backgroundColor = .darkGray
            c.isReleasedWhenClosed = false
            c.ignoresMouseEvents = true
            c.order(.above, relativeTo: window.windowNumber)
            cover = c
        default:
            awake = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "Measuring")
            looking(false)
            window.orderBack(nil)
        }
    }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { loaded?(); loaded = nil }
    var pids: [String: pid_t] {
        var out = ["shell": getpid()]
        for (k, v) in ["page": "_webProcessIdentifier", "graphics": "_gpuProcessIdentifier"] { if let p = web.value(forKey: v) as? NSNumber, p.int32Value > 0 { out[k] = p.int32Value } }
        return out
    }
}

var page: Page?
let say = { (o: [String: Any]) in
    let d = (try? JSONSerialization.data(withJSONObject: o, options: [.fragmentsAllowed])) ?? Data("{\"error\":\"unreadable\"}".utf8)
    FileHandle.standardOutput.write(d + Data("\n".utf8))
}
@MainActor func hear(_ m: [String: Any]) {
    let id = m["id"] ?? 0
    switch m["do"] as? String {
    case "load":
        page!.loaded = { say(["id": id]) }
        page!.web.load(URLRequest(url: URL(string: m["url"] as! String)!))
    case "eval":
        page!.web.callAsyncJavaScript(m["js"] as! String, arguments: [:], in: nil, in: .page) { r in
            switch r {
            case .success(let v): say(["id": id, "value": v is NSNull ? NSNull() : v])
            case .failure(let e): say(["id": id, "error": "\((e as NSError).userInfo)"])
            }
        }
    case "seen":
        page!.seen(m["how"] as! String)
        say(["id": id])
    case "size":
        page!.window.setContentSize(NSSize(width: m["w"] as! Double, height: m["h"] as! Double))
        say(["id": id])
    case "shot":
        page!.web.takeSnapshot(with: nil) { image, e in
            if let t = image?.tiffRepresentation, let b = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) {
                try? b.write(to: URL(fileURLWithPath: m["to"] as! String))
                say(["id": id])
            } else { say(["id": id, "error": "\(String(describing: e))"]) }
        }
    case "use":
        var who = page?.pids ?? [:]
        for (k, v) in m["pids"] as? [String: Int] ?? [:] { who[k] = pid_t(v) }
        let g = graphics()
        say(["id": id, "at": ProcessInfo.processInfo.systemUptime * 1000, "use": who.compactMapValues { use($0, g) }, "pids": who.mapValues { Int($0) }])
    default: say(["id": id, "error": "What is that?"])
    }
}
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
if !CommandLine.arguments.contains("meter") {
    app.setActivationPolicy(.accessory)
    page = Page(w: 1360, h: 860)
}
Thread.detachNewThread {
    while let l = readLine() {
        guard let m = (try? JSONSerialization.jsonObject(with: Data(l.utf8))) as? [String: Any] else { continue }
        DispatchQueue.main.async { MainActor.assumeIsolated { hear(m) } }
    }
    exit(0)
}
app.run()
