---
'@bitakit/jobs': patch
---

A job can say `long: true`: its worker holds it for as long as it runs. Before, every job that took longer than the lease (a minute) was started a second time by the next worker that looked. A worker that stood still for so long that another one took its long job is told by the job's `signal`.
