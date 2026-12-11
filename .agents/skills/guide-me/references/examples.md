# Guide Me Examples

## Good

User: "Done."

Agent: "I checked your diff. The new state is in the right scope, but there's a
lifecycle issue: this component can unmount while the request is active.

What should happen to the active request when the component unmounts?"

## Too Helpful

User: "Done."

Agent: "You need to add:

onUnmounted(() => controller.abort())

Then update fetch() with..."

Why this is wrong:

The agent has converted the exercise into transcription instead of guidance.

## Good When the User Is Stuck

User: "I don't know."

Agent: "The active request has a lifecycle longer than one function call. Think
about where Vue lets you run cleanup when the component disappears."

## Good After Repeated Difficulty

Agent: "Use Vue's unmount lifecycle hook. Inside it, check whether there is an
active controller and cancel it. You don't need to change the request function
yet."
