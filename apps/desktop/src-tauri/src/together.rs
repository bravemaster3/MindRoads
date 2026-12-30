//! Windows ends the model program when this app ends, even after a crash.
use std::{ffi::c_void, mem::size_of, ptr::null, sync::OnceLock};
use tokio::process::Child;
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JobObjectExtendedLimitInformation,
    SetInformationJobObject,
};

/// The handle is never closed by us. Windows closes it with the app, and that ends the job.
fn job() -> Option<*mut c_void> {
    static JOB: OnceLock<usize> = OnceLock::new();
    let handle = *JOB.get_or_init(|| {
        let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        // SAFETY: the pointers are null or point to `limits`, which lives through both calls.
        unsafe {
            let job = CreateJobObjectW(null(), null());
            let set = !job.is_null()
                && SetInformationJobObject(
                    job,
                    JobObjectExtendedLimitInformation,
                    (&raw const limits).cast(),
                    size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                ) != 0;
            if set { job as usize } else { 0 }
        }
    });
    (handle != 0).then_some(handle as *mut c_void)
}

/// False when Windows refuses. The model then still ends with a normal close.
pub fn end_with_app(child: &Child) -> bool {
    match (job(), child.raw_handle()) {
        // SAFETY: both handles are open: the job forever, the child while it is borrowed.
        (Some(job), Some(process)) => unsafe { AssignProcessToJobObject(job, process) != 0 },
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    #[tokio::test]
    async fn takes_a_child_into_the_job() {
        let mut child = tokio::process::Command::new("cmd")
            .args(["/c", "pause"])
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        assert!(super::end_with_app(&child));
        child.kill().await.unwrap();
    }
}
