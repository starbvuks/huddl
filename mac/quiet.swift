// Keeps the windows of what the models run off the user's screen. The room's service starts it and is its parent: every app further down that family
// (a test with a window of its own, a browser taking pictures) is hidden the moment it shows up, and never keeps the front.
// The service says over its input which families may be seen: "show PID" and "hide PID", and asks with
// "idle 0" for how many seconds nobody has touched the keys or the mouse. It ends with the service.
import AppKit
setvbuf(stdout, nil, _IOLBF, 0)

let root = CommandLine.arguments.count > 1 ? pid_t(CommandLine.arguments[1]) ?? getppid() : getppid()
let trusted = AXIsProcessTrusted()
var seen = Set<pid_t>(), shown = Set<pid_t>()

func parent(_ p: pid_t) -> pid_t {
    var i = kinfo_proc(), size = MemoryLayout<kinfo_proc>.stride, name: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, p]
    return sysctl(&name, 4, &i, &size, nil, 0) == 0 && size > 0 ? i.kp_eproc.e_ppid : 0
}
// Started by a model: the service is above it, and nothing between the two may be seen.
func theirs(_ p: pid_t) -> Bool {
    var at = p
    for _ in 0..<40 {
        if shown.contains(at) { return false }
        at = parent(at)
        if at == root { return !shown.contains(p) }
        if at <= 1 { return false }
    }
    return false
}
// An app without a place in the Dock does not listen to hide(). Accessibility can still hide it, where the user has allowed that for Huddl.
func hide(_ a: NSRunningApplication) {
    if a.activationPolicy == .regular, !a.isHidden { a.hide() } // told twice, it comes back
    guard trusted else { return }
    let app = AXUIElementCreateApplication(a.processIdentifier)
    AXUIElementSetMessagingTimeout(app, 0.25); AXUIElementSetAttributeValue(app, kAXHiddenAttribute as CFString, kCFBooleanTrue)
}
// The service and everything between it and this one, nearest first, so that it knows which command it came from.
func family(_ p: pid_t) -> String {
    var at = p, all: [String] = []
    while at > 1, at != root, all.count < 40 { all.append(String(at)); at = parent(at) }
    return all.joined(separator: "<")
}
// A window that opens later shows its app again, so those are listened for.
var listening: [pid_t: AXObserver] = [:]
func listen(_ p: pid_t) {
    var made: AXObserver?
    guard listening[p] == nil, AXObserverCreate(p, { _, _, _, about in
        if let about, let a = NSRunningApplication(processIdentifier: pid_t(Int(bitPattern: about))), theirs(a.processIdentifier) { hide(a) }
    }, &made) == .success, let o = made else { return }
    let app = AXUIElementCreateApplication(p), about = UnsafeMutableRawPointer(bitPattern: Int(p))
    guard AXObserverAddNotification(o, app, kAXWindowCreatedNotification as CFString, about) == .success else { return }
    AXObserverAddNotification(o, app, kAXApplicationShownNotification as CFString, about)
    CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(o), .commonModes); listening[p] = o
}
func hush(_ a: NSRunningApplication) {
    let p = a.processIdentifier
    guard p > 0, p != getpid(), a.executableURL?.lastPathComponent != "huddl-pdf", a.executableURL?.path.contains("/Cua") != true, theirs(p) else { return }
    if seen.insert(p).inserted { print("hidden \(family(p)) \(a.localizedName ?? a.executableURL?.lastPathComponent ?? "")") }
    hide(a)
    // An app that has only just begun may not listen yet, and one that comes forward shows itself again.
    for wait in [0.01, 0.03, 0.06, 0.1, 0.15, 0.2, 0.3, 0.4, 0.8, 1.6] { DispatchQueue.main.asyncAfter(deadline: .now() + wait) { if !a.isTerminated, theirs(p) { listen(p); hide(a) } } }
}

print("trusted \(trusted)")
let here = NSWorkspace.shared, tell = here.notificationCenter
let list = here.observe(\.runningApplications, options: [.new]) { _, c in c.newValue?.forEach(hush) }
for n in [NSWorkspace.didLaunchApplicationNotification, NSWorkspace.didActivateApplicationNotification, NSWorkspace.didUnhideApplicationNotification] {
    tell.addObserver(forName: n, object: nil, queue: .main) { if let a = $0.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication { hush(a) } }
}
tell.addObserver(forName: NSWorkspace.didTerminateApplicationNotification, object: nil, queue: .main) { if let a = $0.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication { listening[a.processIdentifier] = nil; seen.remove(a.processIdentifier) } }
func idle() -> Int { Int(CGEventSource.secondsSinceLastEventType(.hidSystemState, eventType: CGEventType(rawValue: ~0)!)) }
FileHandle.standardInput.readabilityHandler = { h in
    let d = h.availableData
    if d.isEmpty { exit(0) }
    let lines = String(decoding: d, as: UTF8.self).split(separator: "\n").map { $0.split(separator: " ") }
    DispatchQueue.main.async { for l in lines where l.count == 2 { if l[0] == "idle" { print("idle \(idle())") } else if let p = pid_t(l[1]) { if l[0] == "show" { shown.insert(p) } else { shown.remove(p) } } } }
}
withExtendedLifetime(list) { RunLoop.main.run() }
