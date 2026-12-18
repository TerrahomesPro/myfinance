// swift-tools-version: 6.0
// FinanceCore — οικονομικός πυρήνας του My Finance & TerraHomes.
// Τα targets MoneyKit και DomainCore είναι pure Swift: χτίζονται και τεστάρονται
// σε macOS, Linux και Windows (`swift test`). Βλ. docs/ARCHITECTURE.md §2, §6.
import PackageDescription

let package = Package(
    name: "FinanceCore",
    platforms: [.iOS("26.0"), .macOS("15.0")],
    products: [
        .library(name: "MoneyKit", targets: ["MoneyKit"]),
        .library(name: "DomainCore", targets: ["DomainCore"]),
    ],
    targets: [
        .target(name: "MoneyKit"),
        .target(name: "DomainCore", dependencies: ["MoneyKit"]),
        // Παράγει διανύσματα ελέγχου (JSON) για τον TypeScript πυρήνα της web εφαρμογής (D-024).
        .executableTarget(name: "VectorGen", dependencies: ["MoneyKit", "DomainCore"]),
        .testTarget(name: "MoneyKitTests", dependencies: ["MoneyKit"]),
        .testTarget(name: "DomainCoreTests", dependencies: ["DomainCore", "MoneyKit"]),
    ],
    swiftLanguageModes: [.v6]
)
