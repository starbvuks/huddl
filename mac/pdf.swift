// Turns one finished page layout into a PDF, for the room's service. It reads {html, js, title, w, h} and prints what the layout said, with the PDF in it.
// With shot it prints a PNG of a page someone made instead; that page may run its own scripts, sealed off from everything by its policy.
// With url it opens a page of a project on this Mac instead, as nobody in particular (no sign-ins, nothing kept), and prints pictures of all of it: it scrolls down and puts the pieces together, so what is as tall as the window stays that tall.
// With dark it is shown as somebody sees it who likes the dark, or the light when that is false.
// With look it also runs that script beside the finished page and hands back the text it answers; with blind it does only that.
// Otherwise nothing in the document can run or load anything: its scripts are off, and only the layout script given here runs.
import AppKit
import PDFKit
import WebKit

func stop(_ why: String) -> Never { FileHandle.standardError.write(Data(why.utf8)); exit(1) }
struct Job: Decodable { let html, js, title: String; let w, h: Double; let shot: Bool?; let url: String?; let most: Double?; let look: String?; let blind: Bool?; let dark: Bool?; let first, last: String? } // w and h in points; for a picture of a page, in its own pixels

// What the script that came with the job has to say about the page. It runs apart from the page's own scripts.
@MainActor func asked(_ web: WKWebView, _ job: Job) async -> String {
    guard let js = job.look else { return "" }
    return (try? await web.callAsyncJavaScript(js, arguments: [:], in: nil, contentWorld: .defaultClient) as? String) ?? ""
}

final class Maker: NSObject, WKNavigationDelegate {
    let web: WKWebView, job: Job
    init(_ job: Job) {
        self.job = job
        let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent(); c.defaultWebpagePreferences.allowsContentJavaScript = job.shot == true; let k = job.shot == true ? 1 : 0.75
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: job.w / k, height: job.h / k), configuration: c); super.init(); web.navigationDelegate = self; web.loadHTMLString(job.html, baseURL: nil)
    }
    func webView(_ v: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) { decisionHandler(a.request.url?.absoluteString == "about:blank" ? .allow : .cancel) }
    func webView(_ v: WKWebView, didFinish n: WKNavigation!) { Task { @MainActor in
        do {
            if job.shot == true {
                if job.blind != true { try? await Task.sleep(nanoseconds: 700_000_000) }
                let said = await asked(web, job)
                if job.blind == true { FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: ["said": said])); exit(0) }
                let c = WKSnapshotConfiguration(); c.rect = web.bounds; c.snapshotWidth = NSNumber(value: min(job.w, 1100)); c.afterScreenUpdates = true
                let trouble = try? await web.evaluateJavaScript("window.__trouble || ''") as? String; let image = try await web.takeSnapshot(configuration: c)
                guard let t = image.tiffRepresentation, let b = NSBitmapImageRep(data: t), let png = b.representation(using: .png, properties: [:]) else { stop("no picture") }
                FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: ["png": png.base64EncodedString(), "trouble": trouble ?? "", "said": said])); exit(0)
            }
            guard var said = try await web.callAsyncJavaScript(job.js, arguments: [:], in: nil, contentWorld: .defaultClient) as? [String: Any], let pages = said["pages"] as? Int, pages > 0, pages <= 200 else { stop("no pages") }
            web.frame = NSRect(x: 0, y: 0, width: job.w / 0.75, height: job.h / 0.75 * Double(pages)); let all = PDFDocument()
            for i in 0..<pages {
                let c = WKPDFConfiguration(); c.rect = CGRect(x: 0, y: job.h * Double(i), width: job.w, height: job.h)
                guard let one = PDFDocument(data: try await web.pdf(configuration: c)), let p = one.page(at: 0) else { stop("no page") }; all.insert(p, at: i)
            }
            all.documentAttributes = [PDFDocumentAttribute.titleAttribute: job.title, PDFDocumentAttribute.creatorAttribute: "Huddl"]
            guard let data = all.dataRepresentation() else { stop("no file") }; said["pdf"] = data.base64EncodedString()
            FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: said)); exit(0)
        } catch { stop(error.localizedDescription) }
    } }
}

// What moves is at its end, what is loaded late is there, and what sticks to the window is only in the first piece.
let READY = "await Promise.race([Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.decode().catch(() => {}); }).concat(document.fonts.ready)), new Promise(r => setTimeout(r, 2500))]); for (const a of document.getAnimations()) { try { a.finish(); } catch { a.pause(); } } return Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);"
let LOOSE = "for (const e of document.querySelectorAll('body *')) { const p = getComputedStyle(e).position; if (p === 'fixed') e.style.setProperty('visibility', 'hidden', 'important'); else if (p === 'sticky') { e.style.setProperty('position', 'relative', 'important'); e.style.setProperty('inset', 'auto', 'important'); } }"
let DOWN = "document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, y); await new Promise(r => setTimeout(r, 120)); for (const a of document.getAnimations()) { try { a.finish(); } catch { a.pause(); } } return scrollY;"

final class Seer: NSObject, WKNavigationDelegate, WKUIDelegate {
    let web: WKWebView, job: Job, home: URL
    var began = false
    init(_ job: Job, _ url: URL) {
        self.job = job; home = url
        let c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent(); c.mediaTypesRequiringUserActionForPlayback = .all
        c.userContentController.addUserScript(WKUserScript(source: "const s = document.createElement('style'); s.textContent = '::-webkit-scrollbar { display: none }'; document.documentElement.append(s)", injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient)) // a scroll bar would take a strip off the page
        if let js = job.first { c.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page)) } // listens to the page from its first line on
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: job.w, height: job.h), configuration: c); super.init(); web.navigationDelegate = self; web.uiDelegate = self
        if let dark = job.dark { web.appearance = NSAppearance(named: dark ? .darkAqua : .aqua) }
        web.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 12))
    }
    // It stays on the page's own address. Anything else, a sign-in elsewhere for one, is not the project.
    func webView(_ v: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let u = a.request.url, own = u?.host == home.host && u?.port == home.port && u?.scheme == home.scheme, inner = a.targetFrame?.isMainFrame == false && ["about", "data", "blob"].contains(u?.scheme ?? "")
        if !own && a.targetFrame?.isMainFrame != false { stop("it left the project") }; decisionHandler(own || inner ? .allow : .cancel)
    }
    func webView(_ v: WKWebView, decidePolicyFor r: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if r.isForMainFrame { if let h = r.response as? HTTPURLResponse, h.statusCode >= 400 { stop("it answered \(h.statusCode)") }; if r.response.mimeType != "text/html" { stop("not a page") } }; decisionHandler(.allow)
    }
    func webView(_ v: WKWebView, didFail n: WKNavigation!, withError e: Error) { if !began { stop(e.localizedDescription) } }
    func webView(_ v: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { stop(e.localizedDescription) }
    func webView(_ v: WKWebView, didFinish n: WKNavigation!) { if began { return }; began = true; Task { @MainActor in do { try await look() } catch { stop(error.localizedDescription) } } }
    func say(_ js: String, _ a: [String: Any] = [:]) async throws -> Double { (try await web.callAsyncJavaScript(js, arguments: a, in: nil, contentWorld: .defaultClient) as? NSNumber)?.doubleValue ?? 0 }
    @MainActor func look() async throws {
        try await Task.sleep(nanoseconds: 500_000_000); let tall = min(max(try await say(READY), job.h), job.most ?? 4000), k = job.w < 600 ? 2 : min(1.25, 1600 / job.w), W = Int(job.w * k), H = Int(tall * k)
        guard let all = canvas(W, H) else { stop("no picture") }; all.setFillColor(.white); all.fill(CGRect(x: 0, y: 0, width: W, height: H)); all.interpolationQuality = .high
        var y = 0.0; while y < tall - 1 {
            if y > 0 { _ = try await say(LOOSE) }; let at = try await say(DOWN, ["y": y]), c = WKSnapshotConfiguration(); c.snapshotWidth = NSNumber(value: job.w * k); c.afterScreenUpdates = true
            let image = try await web.takeSnapshot(configuration: c); guard let g = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else { stop("no picture") }
            all.draw(g, in: CGRect(x: 0, y: Double(H) - (at + job.h) * k, width: Double(W), height: job.h * k)); if at < y - 1 { break }; y += job.h
        }
        _ = try await say(DOWN, ["y": 0]); let said = await asked(web, job)
        var heard = ""; if let js = job.last { heard = (try? await web.callAsyncJavaScript(js, arguments: [:], in: nil, contentWorld: .page) as? String) ?? "" }
        guard let whole = all.makeImage() else { stop("no picture") }; let sw = min(480, W), sh = max(1, H * sw / W)
        // A small one for the board, and one so small that two pictures can be compared by it.
        let small = scaled(whole, sw, sh), tiny = scaled(whole, 24, 48); var sign = Data(); if let d = tiny?.dataProvider?.data as Data?, let t = tiny { for r in 0..<48 { for x in 0..<24 { let i = r * t.bytesPerRow + x * 4; sign.append(contentsOf: d[i..<i + 3]) } } }
        guard let big = jpeg(whole), let little = small.flatMap(jpeg) else { stop("no picture") }
        FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: ["jpg": big.base64EncodedString(), "small": little.base64EncodedString(), "sign": sign.base64EncodedString(), "w": job.w, "h": tall, "title": web.title ?? "", "said": said, "heard": heard, "url": web.url?.absoluteString ?? ""])); exit(0)
    }
    func canvas(_ w: Int, _ h: Int) -> CGContext? { CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) }
    func scaled(_ i: CGImage, _ w: Int, _ h: Int) -> CGImage? { let c = canvas(w, h); c?.interpolationQuality = .high; c?.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h)); return c?.makeImage() }
    func jpeg(_ i: CGImage) -> Data? { NSBitmapImageRep(cgImage: i).representation(using: .jpeg, properties: [.compressionFactor: 0.74]) }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited)
guard let job = try? JSONDecoder().decode(Job.self, from: FileHandle.standardInput.readDataToEndOfFile()) else { stop("bad job") }
var maker: NSObject
if let said = job.url { guard let u = URL(string: said), u.scheme == "http", ["127.0.0.1", "localhost", "::1", "[::1]"].contains(u.host ?? "") else { stop("only pages on this Mac") }; maker = Seer(job, u) } else { maker = Maker(job) }
DispatchQueue.main.asyncAfter(deadline: .now() + 25) { stop("it took too long") }
app.run()
