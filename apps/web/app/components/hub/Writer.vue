<!--
  The box's editor (docs/LOOP.md §1a): what you see is what you write. TipTap, on its own rather than
  through Nuxt UI, so it takes the hub's look and its security policy as they are — TipTap's injected
  stylesheet is off (the hub allows styles from its own stylesheet only) and its rules live in
  styles.css under `.writer`.

  It understands what is pasted into it: a picture is uploaded and shown in place, an error or a log
  becomes a code block, a link stays a link. It knows the team: `@` suggests people and `#` the
  team's groups. What it emits is markdown (utils/markdown.ts), the form every piece of work is in.

  `plain` is for words read as they were typed: a reply that goes to a customer's app or email, an
  agent, a reason. It gives back exactly the lines written, with no formatting to lose or escape.
-->
<script setup lang="ts">
import Image from "@tiptap/extension-image";
import Mention from "@tiptap/extension-mention";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import { Fragment, Slice } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/vue-3";
import { htmlToMarkdown } from "~/utils/markdown";

const props = withDefaults(
  defineProps<{
    placeholder?: string;
    /** What a screen reader calls it; the placeholder when there is none. */
    label?: string;
    modelValue?: string;
    people?: { handle: string; name: string }[];
    groups?: { slug: string; name: string }[];
    disabled?: boolean;
    plain?: boolean;
    maxlength?: number;
    autofocus?: boolean;
  }>(),
  { placeholder: "", people: () => [], groups: () => [] },
);
const emit = defineEmits<{
  change: [text: string];
  "update:modelValue": [text: string];
  problem: [message: string];
  /** Cmd or Ctrl and Enter. */
  submit: [];
  /** A picture pasted or dropped in a plain field, which holds none itself. */
  file: [file: File];
}>();
const { api } = useHub();

/** A pasted run of text that reads as an error or a log, so it is kept verbatim in a code block. */
function looksLikeLog(text: string): boolean {
  const lines = text.split("\n");
  if (lines.length < 2) return false;
  return (
    /(^|\n)\s*(at |File "|Traceback|Error:|Exception|\[\d{4}-\d{2}-\d{2}|\d{2}:\d{2}:\d{2}[.,]\d)/.test(
      text,
    ) || lines.filter((l) => /^\s{2,}\S/.test(l)).length >= 2
  );
}

async function upload(file: File): Promise<string | null> {
  const name = file.name.replace(/[^\x20-\x7e]/g, "") || "picture";
  try {
    const got = await api<{ shot: { url: string } }>("/v1/shots", {
      method: "POST",
      headers: { "content-type": file.type, "x-shot-name": name },
      body: file,
    });
    return got?.shot.url ?? null;
  } catch (e) {
    emit("problem", (e as Error).message);
    return null;
  }
}

/** The open suggestion list, for `@` or `#`, drawn by this component rather than a popup library. */
interface Option {
  id: string;
  label: string;
  hint: string;
}
const menu = reactive({
  open: false,
  items: [] as Option[],
  index: 0,
  left: 0,
  top: 0,
  pick: (_o: Option) => {},
});
/** Under the cursor, or over it when the list would run past the bottom of the screen. */
function place(r?: DOMRect | null) {
  if (!r) return;
  // w-64 wide; an item is 2.25rem tall in 4px of padding.
  const height = menu.items.length * 36 + 8;
  menu.left = Math.max(8, Math.min(r.left, window.innerWidth - 256 - 8));
  menu.top = r.bottom + 4 + height > window.innerHeight ? r.top - 4 - height : r.bottom + 4;
}
function suggestion(char: "@" | "#") {
  return {
    char,
    items: ({ query }: { query: string }): Option[] => {
      const q = query.toLowerCase();
      const all =
        char === "@"
          ? props.people.map((p) => ({ id: p.handle, label: p.handle, hint: p.name }))
          : props.groups.map((g) => ({ id: g.slug, label: g.slug, hint: g.name }));
      return all
        .filter((o) => o.label.toLowerCase().includes(q) || o.hint.toLowerCase().includes(q))
        .slice(0, 6);
    },
    render: () => ({
      onStart: (p: {
        items: Option[];
        command: (o: { id: string; label: string }) => void;
        clientRect?: (() => DOMRect | null) | null;
      }) => {
        Object.assign(menu, { open: p.items.length > 0, items: p.items, index: 0 });
        menu.pick = (o) => p.command({ id: o.id, label: o.label });
        place(p.clientRect?.());
      },
      onUpdate: (p: {
        items: Option[];
        command: (o: { id: string; label: string }) => void;
        clientRect?: (() => DOMRect | null) | null;
      }) => {
        Object.assign(menu, { open: p.items.length > 0, items: p.items, index: 0 });
        menu.pick = (o) => p.command({ id: o.id, label: o.label });
        place(p.clientRect?.());
      },
      onKeyDown: ({ event }: { event: KeyboardEvent }) => {
        if (!menu.open) return false;
        if (event.key === "ArrowDown") menu.index = (menu.index + 1) % menu.items.length;
        else if (event.key === "ArrowUp")
          menu.index = (menu.index - 1 + menu.items.length) % menu.items.length;
        else if (event.key === "Enter" || event.key === "Tab") {
          const o = menu.items[menu.index];
          if (o) menu.pick(o);
        } else if (event.key === "Escape") menu.open = false;
        else return false;
        return true;
      },
      onExit: () => {
        menu.open = false;
      },
    }),
  };
}

/** One paragraph a line, so what comes out of a plain field is what went in. */
const linesOf = (text: string) => ({
  type: "doc",
  content: text
    .split(/\r\n?|\n/)
    .map((t) => ({ type: "paragraph", content: t ? [{ type: "text", text: t }] : [] })),
});
const valueOf = (e: { isEmpty: boolean; getHTML(): string; getText(o: object): string }) =>
  props.plain ? e.getText({ blockSeparator: "\n" }) : e.isEmpty ? "" : htmlToMarkdown(e.getHTML());
let value = props.modelValue ?? "";

const PLAIN = {
  blockquote: false,
  bold: false,
  bulletList: false,
  code: false,
  codeBlock: false,
  heading: false,
  horizontalRule: false,
  italic: false,
  link: false,
  listItem: false,
  listKeymap: false,
  orderedList: false,
  strike: false,
  trailingNode: false,
  underline: false,
} as const;
const RICH = [
  Image.configure({ inline: false }),
  Mention.configure({
    HTMLAttributes: { class: "writer-mention" },
    // The text a mention becomes is `@handle` or `#group`, the address the rest of Passalong uses.
    renderText: ({ node }) =>
      `${node.attrs.mentionSuggestionChar ?? "@"}${node.attrs.label ?? node.attrs.id}`,
    renderHTML: ({ node, options }) => [
      "span",
      options.HTMLAttributes,
      `${node.attrs.mentionSuggestionChar ?? "@"}${node.attrs.label ?? node.attrs.id}`,
    ],
    suggestions: [suggestion("@"), suggestion("#")],
  }),
];

const editor = useEditor({
  injectCSS: false,
  editable: !props.disabled,
  autofocus: props.autofocus ? "end" : false,
  content: value ? linesOf(value) : undefined,
  coreExtensionOptions: props.plain ? { clipboardTextSerializer: { blockSeparator: "\n" } } : {},
  extensions: [
    StarterKit.configure(
      props.plain ? PLAIN : { link: { openOnClick: false, autolink: true, linkOnPaste: true } },
    ),
    Placeholder.configure({ placeholder: () => props.placeholder }),
    // Counted by node size, which is never under the text's own length: the server cuts at the limit.
    ...(props.maxlength
      ? [CharacterCount.configure({ limit: props.maxlength, mode: "nodeSize" })]
      : []),
    ...(props.plain ? [] : RICH),
  ],
  editorProps: {
    attributes: () => ({
      class: props.plain ? "writer writer-plain" : "writer",
      "aria-label": props.label || props.placeholder,
      "aria-multiline": "true",
      role: "textbox",
    }),
    handleKeyDown: (_view, event) => {
      if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return false;
      emit("submit");
      return true;
    },
    handlePaste: (view, event) => {
      const files = [...(event.clipboardData?.files ?? [])].filter((f) =>
        f.type.startsWith("image/"),
      );
      if (files.length && props.plain) {
        for (const f of files) emit("file", f);
        return true;
      }
      if (files.length) {
        for (const f of files.slice(0, 5))
          upload(f).then((url) => {
            if (url) editor.value?.chain().focus().setImage({ src: url, alt: f.name }).run();
          });
        return true;
      }
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (props.plain) {
        if (!text) return false;
        const { schema, tr } = view.state;
        const lines = linesOf(text).content.map((p) => schema.nodeFromJSON(p));
        view.dispatch(tr.replaceSelection(new Slice(Fragment.from(lines), 1, 1)).scrollIntoView());
        return true;
      }
      if (looksLikeLog(text)) {
        editor.value
          ?.chain()
          .focus()
          .insertContent({
            type: "codeBlock",
            content: [{ type: "text", text: text.replace(/\s+$/, "") }],
          })
          .run();
        return true;
      }
      return false;
    },
    handleDrop: (_view, event) => {
      const files = [...(event.dataTransfer?.files ?? [])].filter((f) =>
        f.type.startsWith("image/"),
      );
      if (!files.length) return false;
      if (props.plain) {
        for (const f of files) emit("file", f);
        return true;
      }
      for (const f of files.slice(0, 5))
        upload(f).then((url) => {
          if (url) editor.value?.chain().focus().setImage({ src: url, alt: f.name }).run();
        });
      return true;
    },
  },
  onUpdate: ({ editor: e }) => {
    value = valueOf(e);
    emit("change", value);
    emit("update:modelValue", value);
  },
});

// Changed from outside: cleared once sent, or another draft opened.
watch(
  () => props.modelValue,
  (v) => {
    if (v === undefined || v === value) return;
    value = v;
    editor.value?.commands.setContent(linesOf(v), { emitUpdate: false });
  },
);

watch(
  () => props.disabled,
  (d) => editor.value?.setEditable(!d),
);
onBeforeUnmount(() => editor.value?.destroy());

/** Add a picture chosen from a file, the way a paste does. */
async function addPicture(file: File) {
  const url = await upload(file);
  if (url) editor.value?.chain().focus().setImage({ src: url, alt: file.name }).run();
}
/**
 * Add any file: a picture is drawn inline; anything else (a PDF, a zip, a text file) is kept as an
 * attachment and named by a link, which the work claims when it is filed, as a reply's files are.
 */
async function addFile(file: File) {
  if (file.type.startsWith("image/")) return addPicture(file);
  try {
    const got = await api<{ attachment: { url: string; name: string } }>("/v1/attachments", {
      method: "POST",
      headers: {
        "content-type": file.type || "application/octet-stream",
        "x-file-name": encodeURIComponent(file.name),
      },
      body: file,
    });
    if (!got?.attachment) return;
    editor.value
      ?.chain()
      .focus()
      .insertContent([
        {
          type: "text",
          text: got.attachment.name,
          marks: [{ type: "link", attrs: { href: got.attachment.url } }],
        },
        { type: "text", text: " " },
      ])
      .run();
  } catch (e) {
    emit("problem", (e as Error).message);
  }
}
function clear() {
  editor.value?.commands.clearContent(true);
}
/** Put text at the cursor: a starter from a chip, or `@` / `#` to open the suggestions. */
function insert(text: string) {
  editor.value?.chain().focus().insertContent(text).run();
}
/** Replace what is written with plain text — an agent's draft — one paragraph per blank line. */
function setText(text: string) {
  editor.value?.commands.setContent(
    {
      type: "doc",
      content: text.split(/\n{2,}/).map((p) => ({
        type: "paragraph",
        content: p.trim() ? [{ type: "text", text: p.trim() }] : [],
      })),
    },
    { emitUpdate: true },
  );
}
const focus = () => editor.value?.commands.focus("end");
defineExpose({ addPicture, addFile, clear, insert, setText, focus });
</script>

<template>
  <div class="writer-shell relative">
    <EditorContent :editor="editor" />
    <!-- The box's own controls sit inside the field, as in a chat box. -->
    <div v-if="$slots.footer" class="flex flex-wrap items-center justify-between gap-2 px-3 pb-3">
      <slot name="footer" />
    </div>
    <ul
      v-if="menu.open"
      class="menu fixed z-40 m-0 w-64 list-none p-1"
      role="listbox"
      :style="{ left: `${menu.left}px`, top: `${menu.top}px` }"
    >
      <li v-for="(o, i) in menu.items" :key="o.id" role="option" :aria-selected="i === menu.index">
        <button
          type="button"
          class="menu-item w-full"
          :class="i === menu.index ? 'bg-surface' : ''"
          @mousedown.prevent="menu.pick(o)"
        >
          <span class="font-medium">{{ o.label }}</span>
          <span v-if="o.hint" class="ml-2 text-xs text-muted">{{ o.hint }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
