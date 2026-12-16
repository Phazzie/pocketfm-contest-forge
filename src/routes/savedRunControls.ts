// Created: 2026-12-15

const seenTickets = new WeakMap<HTMLFormElement, string>();

export function chainAdvance(ticket: string) {
	return (node: HTMLFormElement) => {
		const seen = seenTickets.get(node);
		if (!ticket || ticket === seen) return;
		seenTickets.set(node, ticket);
		node.requestSubmit();
	};
}
