import CoreGraphics
import Foundation
import ImageIO
import PDFKit
import Vision

struct Page: Encodable {
    var page: Int?
    var text: String
    var ocr: Bool
}

struct Extraction: Encodable {
    var pages: [Page]
    var partial: Bool
}

enum ExtractionError: Error {
    case invalidInput
}

func recognize(_ image: CGImage) throws -> String {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    try VNImageRequestHandler(cgImage: image).perform([request])
    return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
}

func rasterize(_ page: PDFPage) -> CGImage? {
    let bounds = page.bounds(for: .mediaBox)
    guard bounds.width.isFinite, bounds.height.isFinite, bounds.width > 0, bounds.height > 0 else { return nil }
    let scale = CGFloat(1800) / max(bounds.width, bounds.height)
    let width = max(1, Int(ceil(bounds.width * scale)))
    let height = max(1, Int(ceil(bounds.height * scale)))
    guard let canvas = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                 bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                 bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
    canvas.setFillColor(gray: 1, alpha: 1)
    canvas.fill(CGRect(x: 0, y: 0, width: width, height: height))
    canvas.scaleBy(x: scale, y: scale)
    page.draw(with: .mediaBox, to: canvas)
    return canvas.makeImage()
}

func extractPDF(_ data: Data) throws -> Extraction {
    guard let document = PDFDocument(data: data), !document.isLocked else { throw ExtractionError.invalidInput }
    let pageLimit = min(document.pageCount, 30)
    var output = Extraction(pages: [], partial: document.pageCount > pageLimit)
    for index in 0..<pageLimit {
        guard let page = document.page(at: index) else { output.partial = true; continue }
        let text = page.string ?? ""
        if !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            output.pages.append(Page(page: index + 1, text: String(text.prefix(24_000)), ocr: false))
            if text.count > 24_000 { output.partial = true }
        } else if let image = rasterize(page), let recognized = try? recognize(image), !recognized.isEmpty {
            output.pages.append(Page(page: index + 1, text: String(recognized.prefix(24_000)), ocr: true))
            if recognized.count > 24_000 { output.partial = true }
        } else {
            output.partial = true
        }
    }
    return output
}

func extractImage(_ data: Data) throws -> Extraction {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
          let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
              kCGImageSourceCreateThumbnailFromImageAlways: true,
              kCGImageSourceCreateThumbnailWithTransform: true,
              kCGImageSourceThumbnailMaxPixelSize: 2200
          ] as CFDictionary) else { throw ExtractionError.invalidInput }
    let recognized = try recognize(image)
    return Extraction(pages: [Page(page: nil, text: String(recognized.prefix(24_000)), ocr: true)],
                      partial: CGImageSourceGetCount(source) > 1 || recognized.count > 24_000)
}

do {
    let data = try FileHandle.standardInput.readToEnd() ?? Data()
    guard data.count <= 20 * 1024 * 1024 else { throw ExtractionError.invalidInput }
    let output = try CommandLine.arguments.dropFirst().first == "pdf" ? extractPDF(data) : extractImage(data)
    FileHandle.standardOutput.write(try JSONEncoder().encode(output))
} catch {
    exit(1)
}
