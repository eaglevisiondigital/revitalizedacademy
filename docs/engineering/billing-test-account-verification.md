# TEST account verification on draft #350

The billing preview and the isolated enrollment preview have distinct database bindings. Verify the served build, review number, deployment context and receiving function before testing.

A successful field token proves only that the public tokenization key works. Query API authentication requires a private merchant-user security key with query permission for the correct environment. The signature verification key is used only by the receiver. A successful status read still requires a matching TEST merchant and processor evidence before any transaction.

The Query API caller sends no login name or password. A username on a historical transaction identifies an action in its history. It cannot attribute a later query to that user. To establish ownership, use the provider's assignment record for that exact key. A roster alone is insufficient. Do not log or export a key to collect this evidence.

Use only the approved TEST integration configuration. Keep checkout submission disabled while identity is unresolved. Never copy a credential into another binding based on a name match. No contact information, account settings, secret values or raw profile responses belong in this document.

For a signed authorization, verify the configured TEST destination and its isolation, the unique order, transaction, amount and currency, the processor read-back, and the signature on the original event bytes. A signed local diagnostic cannot establish provider delivery. Record an uncertain result for review without attempting a second authorization.
