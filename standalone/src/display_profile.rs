//! Optional display timings. Host timings are elapsed time on the display thread.

use std::time::Duration;

const REFRESHES_PER_REPORT: usize = 300;

/// CPU cycles this thread has used so far (Windows only; elsewhere 0).
#[cfg(windows)]
pub fn thread_cycles() -> u64 {
    unsafe extern "system" {
        fn GetCurrentThread() -> *mut std::ffi::c_void;
        fn QueryThreadCycleTime(thread: *mut std::ffi::c_void, cycles: *mut u64) -> i32;
    }
    let mut cycles = 0;
    // SAFETY: the pseudo handle of the current thread and a valid output pointer.
    unsafe { QueryThreadCycleTime(GetCurrentThread(), &mut cycles) };
    cycles
}

#[cfg(not(windows))]
pub fn thread_cycles() -> u64 {
    0
}

#[derive(Default)]
pub struct Sample {
    pub draw: Option<Duration>,
    pub compose: Duration,
    pub swap: Duration,
    pub fence: Duration,
    pub fallback: Duration,
    // Time since the previous refresh timestamp.
    pub interval: Duration,
    // Thread CPU cycles in the fence wait and in the whole refresh, in thousands.
    pub fence_kcycles: u64,
    pub refresh_kcycles: u64,
    // Within the fence wait: creating and flushing the fence, and the costliest single
    // query; and the swap call itself.
    pub flush_kcycles: u64,
    pub query_kcycles: u64,
    pub swap_kcycles: u64,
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
            "display profile refreshes {first}-{} draws {draws} median/p95 ms: draw {} compose {} swap {} fence {} fallback {} interval {} query {} gpu {} kcycles fence {} refresh {} flush {} query {} swap {}",
            self.refreshes,
            self.summary(|s| s.draw),
            self.summary(|s| Some(s.compose)),
            self.summary(|s| Some(s.swap)),
            self.summary(|s| Some(s.fence)),
            self.summary(|s| Some(s.fallback)),
            self.summary(|s| Some(s.interval)),
            self.summary(|s| s.query),
            self.summary(|s| s.gpu),
            self.counts(|s| s.fence_kcycles),
            self.counts(|s| s.refresh_kcycles),
            self.counts(|s| s.flush_kcycles),
            self.counts(|s| s.query_kcycles),
            self.counts(|s| s.swap_kcycles),
        );
        self.samples.clear();
    }

    fn counts(&self, measure: impl Fn(&Sample) -> u64) -> String {
        let mut values: Vec<_> = self.samples.iter().map(measure).collect();
        values.sort_unstable();
        let at = |percent: usize| values[(values.len() * percent).div_ceil(100) - 1];
        format!("{}/{}", at(50), at(95))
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
