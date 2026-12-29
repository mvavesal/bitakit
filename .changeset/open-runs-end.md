---
'@bitakit/workflows': patch
---

A run that was interrupted goes on or ends:

- A step the server stopped in the middle of runs again on the run's next try, as the guide says. Before, every further try failed while writing that step, and the run ended as "The run could not be finished". A step that must not happen twice (an email, a payment) says `once: true`: its run ends there and says that it may be done already. An integration's action is such a step.
- A run that takes longer than a minute is no longer started by a second worker while the first one is still at it; runs that were fine ended as failed. This needs `@bitakit/jobs` 0.3.4.
- A reusable flow's run no longer stays on "Running" after its caller: it goes on with the caller's next try when its values or the database did not answer, and it ends when the caller fails, is stopped or deleted, or takes longer than its step's time. Then no further step starts.
- The last try ends the run also when the server stops during it.
