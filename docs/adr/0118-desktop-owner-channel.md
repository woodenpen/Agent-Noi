# 0118. Desktop owner conversation with optional Feishu

Status: Accepted

A local user used to have to pair a Feishu account before the host started the supervisor. The desktop now owns a stable local channel. Its main chat and floating figure read the same turns, owner cards and live tasks through the existing local socket. Desktop commands and their receipts are kept with the owner cards, outside model context. A user can keep the figure hidden and still chat and answer ordinary approval cards in the main window.

The optional transport verifies the paired account before translating incoming events to the host owner. Desktop input keeps its local source. A callback from a replaced connection cannot act on the owner's behalf. Work, timers and memory belong to the host and survive transport changes. Disconnecting locally removes the saved binding and its local bot credential. It does not delete a bot registered at the provider.

When a paired transport delivers a view, the host keeps the remote message reference for in-place edits. A local delivery gets a desktop-scoped reference. A transport failure leaves the local owner able to receive and answer cards. Pairing later starts with new deliveries and does not send the local conversation history to the phone. Feishu supplies messaging while an online host runs the tasks.
