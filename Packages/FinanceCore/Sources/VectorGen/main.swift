import MoneyKit
import DomainCore
struct G { var s: UInt64 = 2026; mutating func r() -> UInt64 { s &+= 0x9E3779B97F4A7C15; var z = s; z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9; z = (z ^ (z >> 27)) &* 0x94D049BB133111EB; return z ^ (z >> 31) } }
var g = G()
@MainActor func r() -> UInt64 { g.r() }
var split: [String] = [], vat: [String] = [], fmt: [String] = []
for i in 0..<400 {
  let fee = Int64(r() % (i < 200 ? 1_000_000 : 10_000_000_000)) + 1
  let bpv = Int(r() % 10_001)
  let sp = try! CommissionCalculator.split(fee: .cents(fee), rate: try! BasisPoints(bpv))
  split.append("[\(fee),\(bpv),\(sp.agentGross.cents),\(sp.office.cents)]")
  let n = Int64(r() % 100_000_000)
  let a = try! VAT.fromNet(.cents(n)); let b = try! VAT.fromTotal(.cents(n))
  vat.append("[\(n),\(a.vat.cents),\(b.net.cents)]")
  if i < 60 { fmt.append("[\(fee),\"\(GreekFormat.money(.cents(fee)))\",\(bpv),\"\(GreekFormat.percent(try! BasisPoints(bpv)))\"]") }
}
print("{\"split\":[\(split.joined(separator: ","))],\"vat\":[\(vat.joined(separator: ","))],\"fmt\":[\(fmt.joined(separator: ","))]}")
