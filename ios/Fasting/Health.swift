import Foundation
import HealthKit

/// Apple Health sync, driven by the web app (public/js/health.js) through the bridge.
///
/// - write: weigh-ins, water and meals logged in the app are saved to Health. Each sample carries
///   the record's id as its sync identifier, so an edit replaces it and a delete removes it.
/// - read: weigh-ins, water and calories that other apps or devices (a smart scale, a food diary)
///   saved to Health, since the anchors the web app sends back each time. The app's own samples
///   are left out so nothing comes back twice.
/// - activity: daily steps, walking + running distance, active energy, exercise minutes and the
///   workouts themselves, for the Activity and Analytics tabs.
///
/// Health has no type for fasting, so fasts stay in the app.
enum Health {
    static let store = HKHealthStore()

    static let weight = HKQuantityType(.bodyMass)
    static let water = HKQuantityType(.dietaryWater)
    static let energy = HKQuantityType(.dietaryEnergyConsumed)
    static let protein = HKQuantityType(.dietaryProtein)
    static let carbs = HKQuantityType(.dietaryCarbohydrates)
    static let fat = HKQuantityType(.dietaryFatTotal)
    static let steps = HKQuantityType(.stepCount)
    static let activeEnergy = HKQuantityType(.activeEnergyBurned)
    static let distance = HKQuantityType(.distanceWalkingRunning)
    static let exercise = HKQuantityType(.appleExerciseTime)
    static let cycling = HKQuantityType(.distanceCycling)
    static let swimming = HKQuantityType(.distanceSwimming)
    static let distances = [distance, cycling, swimming]

    static let shareTypes: Set<HKSampleType> = [weight, water, energy, protein, carbs, fat]
    static let readTypes: Set<HKObjectType> = [weight, water, energy, protein, carbs, fat, steps, activeEnergy, distance, cycling, swimming, exercise, .workoutType()]

    /// The record types the app reads back, by the web app's store name.
    static let imported: [(store: String, type: HKQuantityType)] = [("weights", weight), ("water", water), ("meals", energy)]

    static func handle(_ body: [String: Any]) async -> [String: Any] {
        guard HKHealthStore.isHealthDataAvailable() else { return ["available": false] }
        do {
            switch body["action"] as? String {
            case "status": return await status()
            case "connect":
                try await store.requestAuthorization(toShare: shareTypes, read: readTypes)
                return await status()
            case "write": return try await write(body)
            case "read":
                // Types added in an app update (distance, exercise minutes) need the sheet once more.
                if (try? await store.statusForAuthorizationRequest(toShare: shareTypes, read: readTypes)) == .shouldRequest {
                    try? await store.requestAuthorization(toShare: shareTypes, read: readTypes)
                }
                return try await read(body)
            default: return ["error": "Unknown Health action"]
            }
        } catch {
            return ["error": error.localizedDescription]
        }
    }

    /// `asked` is true once the permission sheet has been shown. iOS never tells an app which
    /// read permissions were granted, only whether it may write each type.
    static func status() async -> [String: Any] {
        let request = try? await store.statusForAuthorizationRequest(toShare: shareTypes, read: readTypes)
        var canWrite: [String: Bool] = [:]
        for (store, type) in imported { canWrite[store] = Self.store.authorizationStatus(for: type) == .sharingAuthorized }
        return ["available": true, "asked": request == .unnecessary, "canWrite": canWrite]
    }

    // MARK: App -> Health

    private static let syncPrefix = "fasting-app:"

    /// body: { records: [{ store, id, at, kg | ml | kcal, protein?, carbs?, fat?, name? }], deleted: [id] }
    /// Every listed id has its old samples removed first, then the new ones are saved.
    private static func write(_ body: [String: Any]) async throws -> [String: Any] {
        let records = body["records"] as? [[String: Any]] ?? []
        let deleted = body["deleted"] as? [String] ?? []
        let ids = Set(records.compactMap { $0["id"] as? String } + deleted)
        if !ids.isEmpty {
            let predicate = HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier,
                                                        allowedValues: ids.map { syncPrefix + $0 })
            for type in shareTypes where store.authorizationStatus(for: type) == .sharingAuthorized {
                _ = try? await store.deleteObjects(of: type, predicate: predicate)
            }
        }

        var samples: [HKSample] = []
        for r in records {
            guard let id = r["id"] as? String, let at = r["at"] as? Double else { continue }
            let date = Date(timeIntervalSince1970: at / 1000)
            var meta: [String: Any] = [
                HKMetadataKeySyncIdentifier: syncPrefix + id,
                HKMetadataKeySyncVersion: NSNumber(value: Int64(r["version"] as? Double ?? at)),
                HKMetadataKeyWasUserEntered: true,
            ]
            func add(_ type: HKQuantityType, _ value: Double?, _ unit: HKUnit, part: String? = nil) {
                guard let value, value > 0, store.authorizationStatus(for: type) == .sharingAuthorized else { return }
                var m = meta
                // Each sample needs its own sync identifier, so a meal's macros get a suffix.
                if let part { m[HKMetadataKeySyncIdentifier] = "\(syncPrefix)\(id):\(part)" }
                samples.append(HKQuantitySample(type: type, quantity: HKQuantity(unit: unit, doubleValue: value), start: date, end: date, metadata: m))
            }
            switch r["store"] as? String {
            case "weights": add(weight, r["kg"] as? Double, .gramUnit(with: .kilo))
            case "water": add(water, r["ml"] as? Double, .literUnit(with: .milli))
            case "meals":
                if let name = r["name"] as? String, !name.isEmpty { meta[HKMetadataKeyFoodType] = name }
                add(energy, r["kcal"] as? Double, .kilocalorie())
                add(protein, r["protein"] as? Double, .gram(), part: "protein")
                add(carbs, r["carbs"] as? Double, .gram(), part: "carbs")
                add(fat, r["fat"] as? Double, .gram(), part: "fat")
            default: continue
            }
        }
        if !samples.isEmpty { try await store.save(samples) }
        return ["saved": samples.count]
    }

    // MARK: Health -> app

    /// body: { anchors: { weights?: base64, water?: base64, meals?: base64 }, since: ms, activityDays: n }
    /// Returns { added: [{ store, uuid, at, value, name?, source }], deleted: [uuid], anchors, activity }.
    /// The web app saves the anchors only after storing the records, then sends them back next time.
    private static func read(_ body: [String: Any]) async throws -> [String: Any] {
        let anchors = body["anchors"] as? [String: String] ?? [:]
        let since = Date(timeIntervalSince1970: (body["since"] as? Double ?? 0) / 1000)
        let notMine = NSCompoundPredicate(notPredicateWithSubpredicate: HKQuery.predicateForObjects(from: .default()))
        let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
            notMine, HKQuery.predicateForSamples(withStart: since, end: nil),
        ])

        var added: [[String: Any]] = []
        var deleted: [String] = []
        var newAnchors: [String: String] = [:]
        for (name, type) in imported {
            let anchor = anchors[name].flatMap { Data(base64Encoded: $0) }.flatMap {
                try? NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: $0)
            }
            let query = HKAnchoredObjectQueryDescriptor(predicates: [.quantitySample(type: type, predicate: predicate)], anchor: anchor)
            let result = try await query.result(for: store)
            for s in result.addedSamples {
                let value: Double
                switch name {
                case "weights": value = s.quantity.doubleValue(for: .gramUnit(with: .kilo))
                case "water": value = s.quantity.doubleValue(for: .literUnit(with: .milli))
                default: value = s.quantity.doubleValue(for: .kilocalorie())
                }
                var row: [String: Any] = [
                    "store": name, "uuid": s.uuid.uuidString, "at": s.startDate.timeIntervalSince1970 * 1000,
                    "value": value, "source": s.sourceRevision.source.name,
                ]
                if let food = s.metadata?[HKMetadataKeyFoodType] as? String { row["name"] = food }
                added.append(row)
            }
            deleted += result.deletedObjects.map(\.uuid.uuidString)
            let newAnchor: HKQueryAnchor? = result.newAnchor
            if let newAnchor, let data = try? NSKeyedArchiver.archivedData(withRootObject: newAnchor, requiringSecureCoding: true) {
                newAnchors[name] = data.base64EncodedString()
            }
        }

        let days = max(1, min(800, Int(body["activityDays"] as? Double ?? 14)))
        let (activity, workouts) = await activity(days: days)
        return ["added": added, "deleted": deleted, "anchors": newAnchors, "activity": activity, "workouts": workouts]
    }

    /// Steps, distance (m), active energy, exercise minutes and workouts per local day, for the
    /// last `days` days (today included), plus each workout on its own.
    /// Types the app may not read simply come back empty.
    private static func activity(days: Int) async -> ([[String: Any]], [[String: Any]]) {
        let cal = Calendar.current
        let end = Date()
        let start = cal.date(byAdding: .day, value: -(days - 1), to: cal.startOfDay(for: end))!
        let range = HKQuery.predicateForSamples(withStart: start, end: end)
        let key: (Date) -> String = { d in
            let c = cal.dateComponents([.year, .month, .day], from: d)
            return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
        }
        var out: [String: [String: Any]] = [:]

        func daily(_ type: HKQuantityType, _ unit: HKUnit, _ field: String) async {
            let query = HKStatisticsCollectionQueryDescriptor(
                predicate: .quantitySample(type: type, predicate: range), options: .cumulativeSum,
                anchorDate: start, intervalComponents: DateComponents(day: 1))
            guard let collection = try? await query.result(for: store) else { return }
            collection.enumerateStatistics(from: start, to: end) { stats, _ in
                guard let sum = stats.sumQuantity() else { return }
                out[key(stats.startDate), default: [:]][field] = (sum.doubleValue(for: unit)).rounded()
            }
        }
        await daily(steps, .count(), "steps")
        await daily(activeEnergy, .kilocalorie(), "activeKcal")
        await daily(distance, .meter(), "distanceM")
        await daily(exercise, .minute(), "exerciseMin")

        var list: [[String: Any]] = []
        let workouts = HKSampleQueryDescriptor(predicates: [.workout(range)], sortDescriptors: [SortDescriptor(\.startDate)])
        for w in (try? await workouts.result(for: store)) ?? [] {
            var day = out[key(w.startDate), default: [:]]
            day["workouts"] = (day["workouts"] as? Int ?? 0) + 1
            day["workoutMin"] = (day["workoutMin"] as? Double ?? 0) + (w.duration / 60).rounded()
            out[key(w.startDate)] = day
            var item: [String: Any] = [
                "id": w.uuid.uuidString,
                "type": workoutName(w.workoutActivityType),
                "start": w.startDate.timeIntervalSince1970 * 1000,
                "end": w.endDate.timeIntervalSince1970 * 1000,
                "min": (w.duration / 60).rounded(),
                "source": w.sourceRevision.source.name,
            ]
            if let kcal = w.statistics(for: activeEnergy)?.sumQuantity() { item["kcal"] = kcal.doubleValue(for: .kilocalorie()).rounded() }
            if let m = distances.lazy.compactMap({ w.statistics(for: $0)?.sumQuantity() }).first { item["distanceM"] = m.doubleValue(for: .meter()).rounded() }
            list.append(item)
        }
        return (out.map { day, values in values.merging(["day": day]) { a, _ in a } }, list)
    }

    /// A short type name the web app turns into a label and icon (public/js/lib/activity.js).
    private static func workoutName(_ t: HKWorkoutActivityType) -> String {
        switch t {
        case .walking: return "walk"
        case .running: return "run"
        case .cycling: return "cycle"
        case .hiking: return "hike"
        case .swimming: return "swim"
        case .traditionalStrengthTraining, .functionalStrengthTraining: return "strength"
        case .highIntensityIntervalTraining: return "hiit"
        case .yoga: return "yoga"
        case .elliptical: return "elliptical"
        case .rowing: return "row"
        case .stairClimbing, .stairs: return "stairs"
        case .dance, .socialDance, .cardioDance: return "dance"
        case .soccer, .basketball, .tennis: return "sport"
        default: return "other"
        }
    }
}
