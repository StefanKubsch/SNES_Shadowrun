//! Optional display timings. Host timings are elapsed time on the display thread.

use std::time::Duration;

const REFRESHES_PER_REPORT: usize = 300;

#[derive(Default)]
pub struct Sample {
    pub draw: Option<Duration>,
    pub compose: Duration,
    pub swap: Duration,
    pub fence: Duration,
    pub fallback: Duration,
    // Time since the previous refresh timestamp.
    pub interval: Duration,
    pub query: Option<Duration>,
    pub gpu: Option<Duration>,
}

pub struct Profile {
    samples: Vec<Sample>,
    refreshes: usize,
}

impl Profile {
    pub fn from_env() -> Option<Self> {
        std::env::var_os("SHADOWRUN_DISPLAY_PROFILE").map(|_| Self {
            samples: Vec::with_capacity(REFRESHES_PER_REPORT),
            refreshes: 0,
        })
    }

    pub fn record(&mut self, sample: Sample) {
        self.samples.push(sample);
        self.refreshes += 1;
        if self.samples.len() < REFRESHES_PER_REPORT {
            return;
        }
        let draws = self
            .samples
            .iter()
            .filter(|sample| sample.gpu.is_some())
            .count();
        let first = self.refreshes - self.samples.len() + 1;
        println!(
            "display profile refreshes {first}-{} draws {draws} median/p95 ms: draw {} compose {} swap {} fence {} fallback {} interval {} query {} gpu {}",
            self.refreshes,
            self.summary(|s| s.draw),
            self.summary(|s| Some(s.compose)),
            self.summary(|s| Some(s.swap)),
            self.summary(|s| Some(s.fence)),
            self.summary(|s| Some(s.fallback)),
            self.summary(|s| Some(s.interval)),
            self.summary(|s| s.query),
            self.summary(|s| s.gpu),
        );
        self.samples.clear();
    }

    fn summary(&self, measure: impl Fn(&Sample) -> Option<Duration>) -> String {
        let mut values: Vec<_> = self.samples.iter().filter_map(measure).collect();
        if values.is_empty() {
            return "-/-".into();
        }
        values.sort_unstable();
        let ms = |percent: usize| {
            values[(values.len() * percent).div_ceil(100) - 1].as_secs_f64() * 1000.0
        };
        format!("{:.3}/{:.3}", ms(50), ms(95))
    }
}
