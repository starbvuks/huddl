// Offscreen WebKit capture for the site pictures. No window on screen, no Chrome.
// Commands, one per line: SIZE w h | LOAD url | EVAL js | WAIT js | SNAP path | QUIT
import AppKit
import WebKit

final class Host: NSObject, WKNavigationDelegate {
  let web: WKWebView
  let window: NSWindow
  var loaded = false
  var loadError: String?

  init(width: CGFloat, height: CGFloat) {
    let conf = WKWebViewConfiguration()
    web = WKWebView(frame: NSRect(x: 0, y: 0, width: width, height: height), configuration: conf)
    // On a screen so WebKit will paint and run animation frames, but fully transparent,
    // click-through, and never key, so nothing appears on the user's screen.
    window = NSWindow(
      contentRect: NSRect(x: -24000, y: 0, width: width, height: height),
      styleMask: [.borderless],
      backing: .buffered,
      defer: false
    )
    window.isReleasedWhenClosed = false
    window.backgroundColor = .clear
    window.isOpaque = false
    window.alphaValue = 0
    window.ignoresMouseEvents = true
    window.hasShadow = false
    window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
    window.contentView = web
    super.init()
    web.navigationDelegate = self
    // A hidden or transparent window otherwise stops painting and animation frames.
    web.setValue(false, forKey: "windowOcclusionDetectionEnabled")
    window.orderFrontRegardless()
  }

  func resize(width: CGFloat, height: CGFloat) {
    window.setContentSize(NSSize(width: width, height: height))
    web.frame = NSRect(x: 0, y: 0, width: width, height: height)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    loaded = true
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    loadError = error.localizedDescription
    loaded = true
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    loadError = error.localizedDescription
    loaded = true
  }
}

func reply(_ line: String) {
  print(line)
  fflush(stdout)
}

func eval(_ web: WKWebView, _ js: String) -> (Any?, String?) {
  let sem = DispatchSemaphore(value: 0)
  var value: Any?
  var err: String?
  web.evaluateJavaScript(js) { result, error in
    value = result
    err = error?.localizedDescription
    sem.signal()
  }
  let deadline = Date().addingTimeInterval(20)
  while sem.wait(timeout: .now() + 0.05) == .timedOut {
    RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.05))
    if Date() > deadline { return (nil, "eval timed out") }
  }
  return (value, err)
}

func truthy(_ value: Any?) -> Bool {
  if let b = value as? Bool { return b }
  if let n = value as? NSNumber { return n.boolValue }
  if let s = value as? String { return !s.isEmpty && s != "false" && s != "0" }
  return value != nil
}

func snap(_ host: Host, to path: String) -> String? {
  let sem = DispatchSemaphore(value: 0)
  var fail: String?
  let conf = WKSnapshotConfiguration()
  conf.afterScreenUpdates = true
  host.web.takeSnapshot(with: conf) { image, error in
    defer { sem.signal() }
    if let error { fail = error.localizedDescription; return }
    guard let image else { fail = "no image"; return }
    guard let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) else {
      fail = "png encode failed"
      return
    }
    do { try png.write(to: URL(fileURLWithPath: path)) } catch { fail = error.localizedDescription }
  }
  let deadline = Date().addingTimeInterval(20)
  while sem.wait(timeout: .now() + 0.05) == .timedOut {
    RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.05))
    if Date() > deadline { return "snapshot timed out" }
  }
  return fail
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)

var host = Host(width: 1440, height: 900)
reply("READY")

while let line = readLine() {
  let cmd = line.trimmingCharacters(in: .whitespacesAndNewlines)
  if cmd.isEmpty { continue }
  if cmd == "QUIT" { break }
  if cmd.hasPrefix("SIZE ") {
    let parts = cmd.split(separator: " ")
    guard parts.count == 3, let w = Double(parts[1]), let h = Double(parts[2]) else { reply("ERR bad SIZE"); continue }
    host.resize(width: w, height: h)
    reply("OK")
    continue
  }
  if cmd.hasPrefix("LOAD ") {
    let urlText = String(cmd.dropFirst(5))
    guard let url = URL(string: urlText) else { reply("ERR bad url"); continue }
    host.loaded = false
    host.loadError = nil
    host.web.load(URLRequest(url: url))
    let deadline = Date().addingTimeInterval(25)
    while !host.loaded && Date() < deadline {
      RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.05))
    }
    if let err = host.loadError { reply("ERR \(err)") }
    else if !host.loaded { reply("ERR load timed out") }
    else { reply("OK") }
    continue
  }
  if cmd.hasPrefix("EVAL ") {
    let js = String(cmd.dropFirst(5))
    let (value, err) = eval(host.web, js)
    if let err { reply("ERR \(err)"); continue }
    if let value, JSONSerialization.isValidJSONObject(value), let data = try? JSONSerialization.data(withJSONObject: value), let text = String(data: data, encoding: .utf8) {
      reply("VAL \(text)")
    } else if let s = value as? String {
      let data = try! JSONSerialization.data(withJSONObject: s, options: [.fragmentsAllowed])
      reply("VAL \(String(data: data, encoding: .utf8)!)")
    } else if let n = value as? NSNumber {
      if CFGetTypeID(n) == CFBooleanGetTypeID() { reply(n.boolValue ? "VAL true" : "VAL false") }
      else { reply("VAL \(n)") }
    } else if value == nil {
      reply("VAL null")
    } else {
      reply("VAL \(String(describing: value!))")
    }
    continue
  }
  if cmd.hasPrefix("WAIT ") {
    let js = String(cmd.dropFirst(5))
    let deadline = Date().addingTimeInterval(25)
    var ok = false
    var last = ""
    while Date() < deadline {
      let (value, err) = eval(host.web, js)
      if let err { last = err }
      else if truthy(value) { ok = true; break }
      RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.2))
    }
    reply(ok ? "OK" : "ERR wait timed out \(last)")
    continue
  }
  if cmd.hasPrefix("SNAP ") {
    let path = String(cmd.dropFirst(5))
    RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.35))
    if let err = snap(host, to: path) { reply("ERR \(err)") }
    else { reply("OK") }
    continue
  }
  reply("ERR unknown command")
}
