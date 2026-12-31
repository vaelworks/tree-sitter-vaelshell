# tree-sitter-vaelshell

Tree-sitter grammar for [VaelShell](https://github.com/vaelworks/vaelshell) (`vsh`, `vash`, `vshm`) — a C/TypeScript-flavored shell and scripting language: command-first invocations and pipelines, `$variables`, interpolated strings, heredocs, records and closures, `typedef`s, and gradual type hints (`let x: string`, `fn name(a: long = 1) bool { ... }`).

Scope: `source.vsh` · File types: `vsh`, `vash`, `vshm`

The generated parser (`src/parser.c`, `src/grammar.json`, `src/node-types.json`) is committed, so editors can compile the grammar directly without the `tree-sitter` CLI or Node.

## Usage

### Zed

Use the [`vaelworks/zed-vaelshell`](https://github.com/vaelworks/zed-vaelshell) extension. It registers the `vaelshell` language (`.vsh` / `.vash` / `.vshm`) and pins this grammar via `[grammars.vaelshell]` in its `extension.toml`, together with `queries/highlights.scm` (copied to `languages/vaelshell/highlights.scm` in that repo). See that repo's README for install and `vsh lsp` wiring.

### Neovim (nvim-treesitter)

Register the parser (local path or git URL) and install it:

```lua
local parser_config = require("nvim-treesitter.parsers").get_parser_configs()
parser_config.vaelshell = {
  install_info = {
    url = "https://github.com/vaelworks/tree-sitter-vaelshell.git",
    files = { "src/parser.c" },
    branch = "main",
  },
  filetype = { "vsh", "vash", "vshm" },
}
vim.treesitter.language.register("vaelshell", { "vsh", "vash", "vshm" })
```

Then run `:TSInstall vaelshell` (or point `url` at a local checkout — `path` is also supported by `install_info`).

### Helix

Add the grammar source and a language entry to `languages.toml`:

```toml
[[grammar]]
name = "vaelshell"
source = { git = "https://github.com/vaelworks/tree-sitter-vaelshell.git", rev = "main" }

[[language]]
name = "vael-shell"
grammar = "vaelshell"
scope = "source.vsh"
file-types = ["vsh", "vash", "vshm"]
comment-token = "//"
```

(Use a commit SHA for `rev` to pin a version; rebuild with `:tree-sitter!` — spelled `:tree-sitter` in recent Helix — to compile the grammar.)

## Developing

Requires the Tree-sitter CLI (0.26.x):

```sh
tree-sitter generate
tree-sitter test
tree-sitter parse path/to/script.vsh
tree-sitter query queries/highlights.scm path/to/script.vsh
```

Commit `grammar.js` changes together with the regenerated `src/parser.c`, `src/grammar.json`, and `src/node-types.json`.

## Notes & limitations

This is an editor highlighting/folding grammar, not the `vsh` checker. It accepts both command-style (`cmd --flag value`) and call-style (`cmd(--flag value)`) invocations. Known simplifications:

- Heredoc delimiters are not cross-checked for equality (Tree-sitter regexes cannot backreference the opening delimiter); a heredoc body line consisting of a single identifier is treated as the closing delimiter.
- Statements are not newline-terminated in the grammar (newlines are ordinary whitespace), so consecutive bare commands on adjacent lines may parse as one invocation with extra arguments. Semicolons disambiguate. This does not affect highlighting of well-formed programs in typical scripts.

## License

MIT — see [LICENSE.md](LICENSE.md).
