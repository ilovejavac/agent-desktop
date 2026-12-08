import type { ChatDraft, ChatSkillReference } from '../model/draft.ts';

export function readChatDraft(editor: HTMLElement): ChatDraft {
    const parts: (string | ChatSkillReference)[] = [];
    const append = (text: string) => {
        if (!text) return;
        const last = parts.at(-1);
        if (typeof last === 'string') parts[parts.length - 1] = last + text;
        else parts.push(text);
    };

    const read = (parent: Node) => {
        for (const node of Array.from(parent.childNodes)) {
            if (node.nodeType === Node.TEXT_NODE) {
                append(node.textContent ?? '');
            } else if (node instanceof HTMLElement) {
                const { skillName: name, skillPath: path } = node.dataset;
                if (name !== undefined && path !== undefined) {
                    parts.push({ name, path });
                } else if (node.tagName === 'BR') {
                    if (node.nextSibling) append('\n');
                } else {
                    if (node.tagName === 'DIV' && node.previousSibling) append('\n');
                    read(node);
                }
            }
        }
    };
    read(editor);
    return parts;
}

export function cloneDraftSkillChip(template: HTMLSpanElement, { name, path }: ChatSkillReference): HTMLSpanElement {
    const chip = template.cloneNode(true) as HTMLSpanElement;
    chip.contentEditable = 'false';
    chip.dataset.skillName = name;
    chip.dataset.skillPath = path;
    const label = chip.querySelector('[data-slot="chat-skill-name"]');
    if (label) label.textContent = name;
    return chip;
}

export function slashTrigger(editor: HTMLElement) {
    const selection = document.getSelection();
    if (!selection?.isCollapsed || !selection.anchorNode || !editor.contains(selection.anchorNode)) return;
    const node = selection.anchorNode;
    if (node.nodeType !== Node.TEXT_NODE) return;
    const end = selection.anchorOffset;
    const match = /\/([^\s/]*)$/.exec(node.textContent?.slice(0, end) ?? '');
    if (!match) return;
    return { node, start: match.index, end, query: match[1] };
}

export function slashTriggerRange(trigger: NonNullable<ReturnType<typeof slashTrigger>>): Range {
    const range = document.createRange();
    range.setStart(trigger.node, trigger.start);
    range.setEnd(trigger.node, trigger.end);
    return range;
}

export function selectDraftRange(range: Range) {
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
}

export function moveCaretAfterInsertedSkill(editor: HTMLElement) {
    const selection = document.getSelection();
    const anchor = selection?.anchorNode;
    const chip = (anchor instanceof Element ? anchor : anchor?.parentElement)?.closest('[data-skill-name]');
    if (!chip || !editor.contains(chip)) return;
    const range = document.createRange();
    range.setStartAfter(chip);
    range.collapse(true);
    selectDraftRange(range);
}

export function selectAdjacentSkill(editor: HTMLElement, backwards: boolean): boolean {
    const selection = document.getSelection();
    if (!selection?.isCollapsed || !selection.anchorNode || !editor.contains(selection.anchorNode)) return false;
    const { anchorNode, anchorOffset } = selection;
    let adjacent: Node | null | undefined = (anchorNode instanceof Element ? anchorNode : anchorNode.parentElement)?.closest('[data-skill-name]');
    if (!adjacent && anchorNode.nodeType === Node.TEXT_NODE) {
        if (anchorOffset !== (backwards ? 0 : anchorNode.textContent?.length)) return false;
        adjacent = backwards ? anchorNode.previousSibling : anchorNode.nextSibling;
    } else if (!adjacent) {
        adjacent = anchorNode.childNodes[backwards ? anchorOffset - 1 : anchorOffset];
    }
    if (!(adjacent instanceof HTMLElement) || adjacent.dataset.skillName === undefined) return false;
    const range = document.createRange();
    range.selectNode(adjacent);
    selectDraftRange(range);
    return true;
}
