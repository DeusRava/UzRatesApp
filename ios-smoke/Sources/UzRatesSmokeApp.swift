import SwiftUI
import UIKit

@main
struct UzRatesSmokeApp: App {
    var body: some Scene {
        WindowGroup {
            SmokeContentView()
        }
    }
}

private struct CbuRateItem: Decodable {
    let ccy: String
    let rate: String
    let nominal: String
    let date: String

    enum CodingKeys: String, CodingKey {
        case ccy = "Ccy"
        case rate = "Rate"
        case nominal = "Nominal"
        case date = "Date"
    }
}

private struct SmokeContentView: View {
    @State private var probeStatus: String = "Not tested"
    @State private var isLoading: Bool = false

    private var appVersion: String {
        let short = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0"
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "0"
        return "\(short) (\(build))"
    }

    private var bundleId: String {
        Bundle.main.bundleIdentifier ?? "unknown"
    }

    private var osSummary: String {
        "\(UIDevice.current.systemName) \(UIDevice.current.systemVersion)"
    }

    var body: some View {
        NavigationStack {
            List {
                Section("Build Info") {
                    LabeledContent("Application", value: "UzRates iOS Smoke")
                    LabeledContent("Phase", value: "Phase 1")
                    LabeledContent("Version", value: appVersion)
                    LabeledContent("Bundle ID", value: bundleId)
                    LabeledContent("Runtime OS", value: osSummary)
                }

                Section("HTTPS Smoke Check (CBU API)") {
                    Text(probeStatus)
                        .font(.footnote)
                        .foregroundStyle(.secondary)

                    Button(action: runCbuProbe) {
                        HStack {
                            Text(isLoading ? "Checking..." : "Fetch USD Rate from cbu.uz")
                            Spacer()
                            if isLoading {
                                ProgressView()
                            }
                        }
                    }
                    .disabled(isLoading)
                }
            }
            .navigationTitle("UzRates Smoke")
        }
    }

    private func runCbuProbe() {
        guard !isLoading else { return }
        guard let url = URL(string: "https://cbu.uz/ru/arkhiv-kursov-valyut/json/") else {
            probeStatus = "Invalid endpoint URL"
            return
        }

        isLoading = true
        probeStatus = "Requesting CBU feed..."

        var request = URLRequest(url: url)
        request.timeoutInterval = 8
        request.cachePolicy = .reloadIgnoringLocalCacheData

        Task {
            defer {
                Task { @MainActor in
                    isLoading = false
                }
            }
            do {
                let (data, response) = try await URLSession.shared.data(for: request)
                guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
                    await MainActor.run {
                        probeStatus = "Unexpected HTTP status"
                    }
                    return
                }
                let items = try JSONDecoder().decode([CbuRateItem].self, from: data)
                guard let usd = items.first(where: { $0.ccy == "USD" }),
                      let rate = Double(usd.rate), rate.isFinite, rate > 0,
                      let nominal = Int(usd.nominal), nominal > 0 else {
                    await MainActor.run {
                        probeStatus = "Invalid CBU payload"
                    }
                    return
                }
                await MainActor.run {
                    probeStatus = "OK: \(usd.nominal) USD = \(usd.rate) UZS (\(usd.date))"
                }
            } catch {
                await MainActor.run {
                    probeStatus = "Network/parse error: \(error.localizedDescription)"
                }
            }
        }
    }
}
