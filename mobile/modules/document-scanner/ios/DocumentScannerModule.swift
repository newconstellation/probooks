import ExpoModulesCore
import UIKit
import VisionKit
import Vision
import PDFKit
import CoreImage
import CryptoKit

/**
 Apple's document scanner (the one in Notes and Files): finds the edges of a
 receipt, crops and straightens it. Optionally turns each page into a crisp,
 high-contrast black and white image, like a scanning app.
 */
public class DocumentScannerModule: Module {
  private var session: ScanSession?

  public func definition() -> ModuleDefinition {
    Name("DocumentScanner")

    Function("isAvailable") { () -> Bool in
      return VNDocumentCameraViewController.isSupported
    }

    AsyncFunction("scanAsync") { (blackAndWhite: Bool, promise: Promise) in
      guard VNDocumentCameraViewController.isSupported else {
        promise.reject("ERR_SCANNER_UNAVAILABLE", "This iPhone can't scan documents.")
        return
      }
      guard let current = self.appContext?.utilities?.currentViewController() else {
        promise.reject("ERR_NO_VIEW", "The scanner could not open.")
        return
      }
      let session = ScanSession(blackAndWhite: blackAndWhite) { [weak self] uris, error in
        self?.session = nil
        if let error = error {
          promise.reject("ERR_SCAN_FAILED", error.localizedDescription)
        } else {
          promise.resolve(uris)
        }
      }
      self.session = session
      let scanner = VNDocumentCameraViewController()
      scanner.delegate = session
      current.present(scanner, animated: true)
    }.runOnQueue(.main)

    // Pictures of a PDF's pages, so a receipt can be previewed and read.
    AsyncFunction("pdfPagesAsync") { (uri: String, maxPages: Int) throws -> [String] in
      return try ReceiptReader.pdfPages(fileURL(uri), maxPages: maxPages)
    }

    // The receipt's text, line by line: a PDF's own text, or OCR of a photo or scan.
    AsyncFunction("readTextAsync") { (uri: String) throws -> [String] in
      return try ReceiptReader.readText(fileURL(uri))
    }
  }
}

private func fileURL(_ uri: String) -> URL {
  if let url = URL(string: uri), url.scheme != nil { return url }
  return URL(fileURLWithPath: uri)
}

enum ReceiptReader {
  static func isPdf(_ url: URL) -> Bool {
    return url.pathExtension.lowercased() == "pdf"
  }

  static func pdfPages(_ url: URL, maxPages: Int) throws -> [String] {
    guard let doc = PDFDocument(url: url) else {
      throw NSError(domain: "DocumentScanner", code: 1,
                    userInfo: [NSLocalizedDescriptionKey: "The PDF could not be opened."])
    }
    let digest = SHA256.hash(data: Data(url.absoluteString.utf8))
      .map { String(format: "%02x", $0) }.joined().prefix(16)
    let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    var uris: [String] = []
    for index in 0..<min(doc.pageCount, max(1, maxPages)) {
      let target = dir.appendingPathComponent("pdfpage-\(digest)-\(index).jpg")
      if FileManager.default.fileExists(atPath: target.path) {
        uris.append(target.absoluteString)
        continue
      }
      guard let page = doc.page(at: index) else { continue }
      let bounds = page.bounds(for: .mediaBox)
      guard bounds.width > 0 else { continue }
      let scale = 1400 / bounds.width
      let image = page.thumbnail(
        of: CGSize(width: bounds.width * scale, height: bounds.height * scale),
        for: .mediaBox)
      guard let data = image.jpegData(compressionQuality: 0.85) else { continue }
      try data.write(to: target)
      uris.append(target.absoluteString)
    }
    return uris
  }

  static func readText(_ url: URL) throws -> [String] {
    if isPdf(url) {
      if let doc = PDFDocument(url: url) {
        var lines: [String] = []
        for index in 0..<min(doc.pageCount, 5) {
          let text = doc.page(at: index)?.string ?? ""
          lines += text.components(separatedBy: .newlines)
        }
        let kept = lines.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        if !kept.isEmpty { return kept }
      }
      // A scanned PDF has no text inside: read the page pictures instead.
      var lines: [String] = []
      for page in try pdfPages(url, maxPages: 3) {
        lines += try ocr(fileURL(page))
      }
      return lines
    }
    return try ocr(url)
  }

  /// Apple's on-device text recognition, joined into rows left to right.
  static func ocr(_ url: URL) throws -> [String] {
    guard let image = UIImage(contentsOfFile: url.path), let cg = image.cgImage else {
      return []
    }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    let handler = VNImageRequestHandler(
      cgImage: cg, orientation: orientation(image.imageOrientation), options: [:])
    try handler.perform([request])
    let found = (request.results ?? []).compactMap { obs -> (CGRect, String)? in
      guard let text = obs.topCandidates(1).first?.string else { return nil }
      return (obs.boundingBox, text)
    }
    // Vision's boxes start at the bottom left: read top to bottom.
    let sorted = found.sorted { $0.0.midY > $1.0.midY }
    var rows: [[(CGRect, String)]] = []
    for item in sorted {
      if let last = rows.last?.first,
         abs(last.0.midY - item.0.midY) < max(last.0.height, item.0.height) * 0.5 {
        rows[rows.count - 1].append(item)
      } else {
        rows.append([item])
      }
    }
    return rows.map { row in
      row.sorted { $0.0.minX < $1.0.minX }.map { $0.1 }.joined(separator: "  ")
    }
  }

  static func orientation(_ o: UIImage.Orientation) -> CGImagePropertyOrientation {
    switch o {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }
}

final class ScanSession: NSObject, VNDocumentCameraViewControllerDelegate {
  private let blackAndWhite: Bool
  private let done: ([String], Error?) -> Void
  private let context = CIContext()

  init(blackAndWhite: Bool, done: @escaping ([String], Error?) -> Void) {
    self.blackAndWhite = blackAndWhite
    self.done = done
  }

  func documentCameraViewController(
    _ controller: VNDocumentCameraViewController,
    didFinishWith scan: VNDocumentCameraScan
  ) {
    var uris: [String] = []
    let dir = FileManager.default.temporaryDirectory
    for index in 0..<scan.pageCount {
      var image = scan.imageOfPage(at: index)
      if blackAndWhite, let enhanced = enhance(image) {
        image = enhanced
      }
      guard let data = image.jpegData(compressionQuality: 0.8) else { continue }
      let url = dir.appendingPathComponent("scan-\(UUID().uuidString).jpg")
      if (try? data.write(to: url)) != nil {
        uris.append(url.absoluteString)
      }
    }
    controller.dismiss(animated: true) {
      self.done(uris, nil)
    }
  }

  func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
    controller.dismiss(animated: true) {
      self.done([], nil)
    }
  }

  func documentCameraViewController(
    _ controller: VNDocumentCameraViewController,
    didFailWithError error: Error
  ) {
    controller.dismiss(animated: true) {
      self.done([], error)
    }
  }

  /// Grayscale, lifted shadows and strong contrast: paper goes white, ink goes black.
  private func enhance(_ image: UIImage) -> UIImage? {
    guard let input = CIImage(image: image) else { return nil }
    var output = input
    if let mono = CIFilter(name: "CIColorControls") {
      mono.setValue(output, forKey: kCIInputImageKey)
      mono.setValue(0.0, forKey: kCIInputSaturationKey)
      mono.setValue(1.9, forKey: kCIInputContrastKey)
      mono.setValue(0.12, forKey: kCIInputBrightnessKey)
      if let result = mono.outputImage { output = result }
    }
    if let sharpen = CIFilter(name: "CISharpenLuminance") {
      sharpen.setValue(output, forKey: kCIInputImageKey)
      sharpen.setValue(0.6, forKey: kCIInputSharpnessKey)
      if let result = sharpen.outputImage { output = result }
    }
    guard let cg = context.createCGImage(output, from: input.extent) else { return nil }
    return UIImage(cgImage: cg, scale: image.scale, orientation: image.imageOrientation)
  }
}
