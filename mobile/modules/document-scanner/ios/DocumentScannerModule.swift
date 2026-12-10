import ExpoModulesCore
import UIKit
import VisionKit
import CoreImage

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
