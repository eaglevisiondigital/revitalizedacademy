# Event checkout · isolated TEST draft

This draft builds on billing review #456, pinned to b4754b4. The first round ended with six verified starts, one completed void with zero net balance, refund blocked on settlement and zero outstanding recovery fixtures. Checks on the scheduled collector, run-due, staff-charge-due, staff-retry and the original #451 switches and claims all passed again before this branch. Neither payments nor the original agreements are to be repeated.

A public plan selector contains no identity or payment authority. An authenticated synthetic member sees only their assigned TEST invoice and must explicitly confirm its exact amount. The fast path uses a current, verified saved method with fresh member confirmation for this purchase. No event URL, GET, QR scan or SMS authorizes a charge, enrollment, recurring mandate or signature. This is a separate TEST lane. It does not change scheduled billing or any existing invoice.
