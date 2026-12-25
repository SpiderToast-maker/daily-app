// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Daily",
    platforms: [.iOS(.v17)],
    products: [.library(name: "Daily", targets: ["Daily"])],
    targets: [
        // Web/ is copied in by build.sh from the project's web files.
        .target(name: "Daily", resources: [.copy("Web")]),
    ],
    swiftLanguageModes: [.v5]
)
