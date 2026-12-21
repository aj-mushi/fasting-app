import SwiftUI
import WidgetKit

@main
struct FastingWidgetsBundle: WidgetBundle {
    var body: some Widget {
        FastLiveActivity()
        FastWidget()
        FungaWidget()
        ZonesWidget()
        WaterWidget()
        TodayWidget()
        JourneyWidget()
        StreakWidget()
        IdeaWidget()
        controls
    }

    @WidgetBundleBuilder private var controls: some Widget {
        if #available(iOS 18.0, *) {
            FastControl()
            WaterControl()
            WeightControl()
        }
    }
}
