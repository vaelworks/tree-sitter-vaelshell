// Tree-sitter grammar for VaelShell (`vsh` / `vash` / `vshm`).
//
// A C/TypeScript-flavored shell: command-first invocations (`git log --oneline`),
// pipelines (`cmd | next`), hyphenated command/function names, `$variables`,
// interpolated strings, heredocs, records/closures, and gradual type hints.
//
// The grammar is deliberately permissive (editor highlighting tolerance): it
// accepts command-style and call-style invocations, quoted/unquoted heredoc
// delimiters are not cross-checked for equality, and a lone-identifier line
// inside a heredoc body ends the body token (see `heredoc_body`).

const PREC = {
  ASSIGNMENT: 1,
  TERNARY: 2,
  LOGICAL: 3,
  PIPELINE: 4,
  RANGE: 5,
  EQUALITY: 6,
  COMPARISON: 7,
  ADDITIVE: 8,
  MULTIPLICATIVE: 9,
  UNARY: 10,
  POSTFIX: 11,
};

const commaSep1 = (rule) => seq(rule, repeat(seq(',', rule)));
const commaSep = (rule) => optional(commaSep1(rule));

module.exports = grammar({
  name: 'vaelshell',

  extras: ($) => [
    /\s/,
    $.line_comment,
    $.block_comment,
    $.line_continuation,
  ],

  word: ($) => $.identifier,

  // A bare identifier may end an expression or start a command invocation
  // whose next argument is a block/record/closure; GLR splits on context.
  conflicts: ($) => [
    [$.command_invocation, $._primary],
    [$.command_invocation, $._expression],
    [$.command_invocation, $.command_argument],
    [$.command_invocation],
    [$.command_invocation, $.redirection],
    [$._argument_expression, $._expression],
    [$.command_invocation, $._argument_expression],
    [$.command_invocation, $._argument_expression, $._expression],
  ],


  rules: {
    program: ($) => repeat($._statement),

    _statement: ($) =>
      choice(
        $.shebang,
        $.import_statement,
        $.export_statement,
        $.module_declaration,
        $.typedef_declaration,
        $.function_declaration,
        $.var_declaration,
        $.if_statement,
        $.switch_statement,
        $.for_statement,
        $.while_statement,
        $.defer_statement,
        $.return_statement,
        $.break_statement,
        $.continue_statement,
        $.fallthrough_statement,
        $.expression_statement,
      ),

    // --- comments & shebang -------------------------------------------------

    shebang: ($) => token(/#![^\n]*/),

    line_comment: ($) => token(/\/\/[^\n]*/),

    block_comment: ($) =>
      token(/\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\//),

    // Trailing `\` + newline joins physical lines (commands, pipelines, chains).
    line_continuation: ($) => token(/\\[ \t]*\n/),

    // --- modules ------------------------------------------------------------

    module_path: ($) =>
      token(/[A-Za-z_][A-Za-z0-9_-]*(?:\/[A-Za-z_][A-Za-z0-9_-]*)*/),

    version_spec: ($) => token(/@[^\s;,\]\)\}]+/),

    module_reference: ($) =>
      seq(
        field('path', choice($.module_path, $.single_quoted_string, $.double_quoted_string)),
        optional(field('version', $.version_spec)),
      ),

    import_statement: ($) =>
      choice(
        seq('import', field('source', $.module_reference), optional(';')),
        seq(
          'import',
          '{',
          commaSep1(field('name', $.identifier)),
          optional(','),
          '}',
          'from',
          field('source', $.module_reference),
          optional(';'),
        ),
      ),

    export_statement: ($) =>
      seq(
        optional(repeat($.attribute)),
        'export',
        choice(
          $.function_declaration,
          $.var_declaration,
          $.typedef_declaration,
          $.module_declaration,
          seq(field('name', $.identifier), '=', field('value', $._value)),
        ),
      ),

    module_declaration: ($) =>
      seq(
        'module',
        optional(field('name', $.module_reference)),
        field('body', $.record_expression),
        optional(';'),
      ),

    // --- types --------------------------------------------------------------

    type_identifier: ($) => token(/[A-Za-z_][A-Za-z0-9_]*/),

    _type: ($) =>
      choice(
        $.union_type,
        $.nullable_type,
        $.generic_type,
        $.array_type,
        seq('(', $._type, ')'),
        $.type_identifier,
      ),

    union_type: ($) =>
      prec.left(1, seq(field('left', $._type), '|', field('right', $._type))),

    nullable_type: ($) =>
      prec.left(PREC.POSTFIX, seq($._type, '?')),

    generic_type: ($) =>
      prec(
        2,
        seq(
          field('name', $.type_identifier),
          '[',
          commaSep1($._type),
          ']',
        ),
      ),

    array_type: ($) => prec(2, seq($._type, '[', ']')),

    // --- attributes ---------------------------------------------------------

    attribute_name: ($) => token(/[A-Za-z_][A-Za-z0-9_]*/),

    attribute: ($) =>
      seq(
        '@',
        field('name', $.attribute_name),
        optional(field('arguments', $.argument_list)),
      ),

    argument_list: ($) =>
      prec(
        PREC.POSTFIX + 1,
        seq(
          '(',
          commaSep(
            choice(
              $.named_argument,
              $.flag_argument,
              $._expression,
            ),
          ),
          optional(','),
          ')',
        ),
      ),

    named_argument: ($) =>
      seq(
        field('name', $.identifier),
        ':',
        field('value', $._expression),
      ),

    // --- declarations -------------------------------------------------------

    var_declaration: ($) =>
      choice(
        seq(
          choice('var', 'let', 'const'),
          field(
            'name',
            choice($.identifier, $.destructuring_pattern, $.list_pattern),
          ),
          optional(seq(':', field('type', $._type))),
          optional(seq('=', field('value', $._value))),
          optional(';'),
        ),
        seq(
          field('name', $.identifier),
          ':=',
          field('value', $._value),
          optional(';'),
        ),
      ),

    destructuring_pattern: ($) =>
      seq(
        '{',
        commaSep(
          choice(
            seq('...', $.identifier),
            seq(
              field('name', $.identifier),
              optional(seq(':', $.identifier)),
            ),
          ),
        ),
        optional(','),
        '}',
      ),

    list_pattern: ($) =>
      seq('[', commaSep1($.identifier), optional(','), ']'),

    typedef_declaration: ($) =>
      seq(
        'typedef',
        field('name', $.type_identifier),
        '{',
        repeat($.typedef_field),
        '}',
        optional(';'),
      ),

    typedef_field: ($) =>
      seq(
        field('name', $.identifier),
        ':',
        field('type', $._type),
        optional(';'),
      ),

    function_declaration: ($) =>
      seq(
        repeat($.attribute),
        'fn',
        field('name', $.identifier),
        optional(field('type_parameters', $.type_parameter_list)),
        field('parameters', $.parameter_list),
        optional(field('return_type', $._type)),
        field('body', $.block),
        optional(';'),
      ),

    type_parameter_list: ($) =>
      seq('<', commaSep1($.type_identifier), '>'),

    parameter_list: ($) =>
      seq('(', commaSep($.parameter), optional(','), ')'),

    parameter: ($) =>
      seq(
        repeat($.attribute),
        optional('...'),
        field('name', $.identifier),
        optional(seq(':', field('type', $._type))),
        optional(seq('=', field('default', $._expression))),
      ),

    // --- control flow -------------------------------------------------------

    if_statement: ($) =>
      seq(
        'if',
        field('condition', $._expression),
        field('consequence', $.block),
        optional(field('alternative', $.else_clause)),
      ),

    else_clause: ($) =>
      seq('else', choice($.if_statement, field('alternative', $.block))),

    switch_statement: ($) =>
      seq(
        'switch',
        field('subject', $._expression),
        '{',
        repeat(choice($.case_clause, $.default_clause)),
        '}',
      ),

    case_clause: ($) =>
      seq(
        'case',
        field('labels', commaSep1($._expression)),
        choice(
          seq(':', repeat($._statement)),
          field('body', $.block),
        ),
      ),

    default_clause: ($) =>
      seq(
        'default',
        choice(
          seq(':', repeat($._statement)),
          field('body', $.block),
        ),
      ),

    fallthrough_statement: ($) => seq('fallthrough', optional(';')),

    for_statement: ($) =>
      seq(
        'for',
        field('variables', commaSep1($.identifier)),
        'in',
        field('iterable', $._expression),
        field('body', $.block),
      ),

    while_statement: ($) =>
      seq(
        'while',
        field('condition', $._expression),
        field('body', $.block),
      ),

    defer_statement: ($) =>
      seq('defer', field('body', $._value)),

    return_statement: ($) =>
      prec.right(
        1,
        seq('return', optional(field('value', $._value)), optional(';')),
      ),

    break_statement: ($) => seq('break', optional(';')),

    continue_statement: ($) => seq('continue', optional(';')),

    try_expression: ($) =>
      seq(
        'try',
        field('body', $.block),
        optional($.catch_clause),
      ),

    catch_clause: ($) =>
      seq(
        'catch',
        optional(seq('(', field('parameter', $.identifier), ')')),
        field('body', $.block),
      ),

    match_expression: ($) =>
      seq(
        'match',
        field('subject', $._expression),
        '{',
        repeat($.match_arm),
        '}',
      ),

    match_arm: ($) =>
      seq(
        field('pattern', commaSep1($._pattern)),
        '=>',
        field('value', $._expression),
        optional(','),
      ),

    _pattern: ($) => $._expression,

    // --- statements / commands ----------------------------------------------

    expression_statement: ($) =>
      seq(
        choice($.command_invocation, $._expression),
        optional(';'),
      ),

    command_invocation: ($) =>
      seq(
        field(
          'name',
          choice(
            $.identifier,
            $.builtin_reference,
            $.member_expression,
            $.path_token,
          ),
        ),
        repeat1(field('argument', $.command_argument)),
      ),

    // Command arguments exclude top-level pipelines/logical chains so that
    // `list | where { |n| ... } | join ","` stays a flat pipeline instead of
    // swallowing the next pipeline stage as a nested argument.
    command_argument: ($) =>
      choice(
        $.flag_argument,
        $.redirection,
        $.env_expansion,
        $.bracket_expansion,
        $._argument_expression,
        $.path_token,
      ),

    _argument_expression: ($) =>
      choice(
        $.binary_expression,
        $.range_expression,
        $.unary_expression,
        $.call_expression,
        $.index_expression,
        $.member_expression,
        $._primary,
      ),

    flag_argument: ($) =>
      prec.right(
        1,
        choice(
          seq(
            field('name', $.long_flag),
            optional(seq('=', field('value', $._argument_expression))),
            optional(field('value', $._argument_expression)),
          ),
          seq(
            field('name', $.short_flag),
            optional(field('value', $._argument_expression)),
          ),
        ),
      ),

    long_flag: ($) => token(/--[A-Za-z][A-Za-z0-9_-]*/),

    short_flag: ($) => token(/-[A-Za-z]+/),

    redirection: ($) =>
      choice(
        // Duplication operators carry no target file.
        seq(
          field(
            'operator',
            token(choice('2>&1', '1>&2', '>&2', '>&1')),
          ),
        ),
        seq(
          field(
            'operator',
            token(choice('&>>', '&>', '2>>', '2>', '<<<', '>>', '>', '<')),
          ),
          field('target', choice($._expression, $.path_token)),
        ),
      ),

    // Paths must not match a bare `//`: that prefix is a line comment.
    path_token: ($) =>
      token(
        /(?:https?:\/\/|~\/|\.\.\/|\.\/)[^\s;|&<>()\[\]{}'"]+|\/[A-Za-z0-9_.\-*][^\s;|&<>()\[\]{}'"]*|\*+[^\s;|&<>()\[\]{}'"]+|[A-Za-z0-9_.\-]+(?:\/[A-Za-z0-9_.\-*]+)+/,
      ),

    // --- expressions --------------------------------------------------------

    _value: ($) => choice($.command_invocation, $._expression),

    _expression: ($) =>
      choice(
        $.assignment_expression,
        $.ternary_expression,
        $.logical_expression,
        $.pipeline_expression,
        $.binary_expression,
        $.range_expression,
        $.unary_expression,
        $.call_expression,
        $.index_expression,
        $.member_expression,
        $._primary,
      ),

    assignment_expression: ($) =>
      prec.right(
        PREC.ASSIGNMENT,
        seq(
          field(
            'left',
            choice(
              $.variable,
              $.identifier,
              $.member_expression,
              $.index_expression,
            ),
          ),
          field('operator', choice('+=', '-=', '=')),
          field('right', $._value),
        ),
      ),

    ternary_expression: ($) =>
      prec.right(
        PREC.TERNARY,
        seq(
          field('condition', $._expression),
          '?',
          field('consequence', $._expression),
          ':',
          field('alternative', $._expression),
        ),
      ),

    logical_expression: ($) =>
      prec.left(
        PREC.LOGICAL,
        seq(
          field('left', choice($.command_invocation, $._expression)),
          field('operator', choice('&&', '||')),
          field('right', choice($.command_invocation, $._expression)),
        ),
      ),

    pipeline_expression: ($) =>
      prec.left(
        PREC.PIPELINE,
        seq(
          field('left', choice($.command_invocation, $._expression)),
          '|',
          field('right', choice($.command_invocation, $._expression)),
        ),
      ),

    binary_expression: ($) =>
      choice(
        prec.left(
          PREC.MULTIPLICATIVE,
          seq(
            field('left', $._expression),
            field('operator', choice('*', '/', '%')),
            field('right', $._expression),
          ),
        ),
        prec.left(
          PREC.ADDITIVE,
          seq(
            field('left', $._expression),
            field('operator', choice('+', '-')),
            field('right', $._expression),
          ),
        ),
        prec.left(
          PREC.COMPARISON,
          seq(
            field('left', $._expression),
            field('operator', choice('<', '<=', '>', '>=')),
            field('right', $._expression),
          ),
        ),
        prec.left(
          PREC.EQUALITY,
          seq(
            field('left', $._expression),
            field('operator', choice('==', '!=')),
            field('right', $._expression),
          ),
        ),
      ),

    range_expression: ($) =>
      prec.left(
        PREC.RANGE,
        seq(
          field('left', $._expression),
          field('operator', choice('..=', '..')),
          field('right', $._expression),
        ),
      ),

    unary_expression: ($) =>
      prec(
        PREC.UNARY,
        seq(
          field('operator', choice('!', '-', '+')),
          field('operand', choice($._expression, $.command_invocation)),
        ),
      ),

    call_expression: ($) =>
      prec.left(
        PREC.POSTFIX,
        seq(
          field(
            'function',
            choice(
              $.identifier,
              $.variable,
              $.member_expression,
              $.index_expression,
              $.call_expression,
              $.parenthesized_expression,
              $.closure_expression,
              $.builtin_reference,
            ),
          ),
          field('arguments', $.argument_list),
        ),
      ),

    index_expression: ($) =>
      prec.left(
        PREC.POSTFIX,
        seq(
          field('object', $._expression),
          '[',
          choice($.slice_expression, $._expression),
          ']',
        ),
      ),

    slice_expression: ($) =>
      seq(
        optional(field('start', $._expression)),
        ':',
        optional(field('end', $._expression)),
      ),

    member_expression: ($) =>
      prec.left(
        PREC.POSTFIX,
        seq(
          field('object', $._expression),
          '.',
          field(
            'member',
            choice($.identifier, $.number, $.single_quoted_string),
          ),
        ),
      ),

    _primary: ($) =>
      choice(
        $.identifier,
        $.variable,
        $.number,
        $.duration,
        $.true,
        $.false,
        $.null,
        $.undefined,
        $.single_quoted_string,
        $.double_quoted_string,
        $.backtick_string,
        $.heredoc,
        $.list_expression,
        $.record_expression,
        $.closure_expression,
        $.block,
        $.parenthesized_expression,
        $.match_expression,
        $.try_expression,
        $.command_substitution,
        $.builtin_reference,
      ),

    parenthesized_expression: ($) =>
      seq('(', $._expression, ')'),

    list_expression: ($) =>
      seq(
        '[',
        commaSep($._expression),
        optional(','),
        ']',
      ),

    record_expression: ($) =>
      seq(
        '{',
        commaSep1(choice($.record_pair, $.spread_element)),
        optional(','),
        '}',
      ),

    record_pair: ($) =>
      seq(
        field(
          'key',
          choice($.identifier, $.single_quoted_string, $.double_quoted_string, $.backtick_string, $.number),
        ),
        ':',
        field('value', $._expression),
      ),

    spread_element: ($) => seq('...', field('value', $._expression)),

    closure_expression: ($) =>
      seq(
        '{',
        '|',
        commaSep(
          field(
            'parameter',
            choice($.identifier, $.variable),
          ),
        ),
        '|',
        repeat($._statement),
        '}',
      ),

    block: ($) => seq('{', repeat($._statement), '}'),

    builtin_reference: ($) =>
      seq('builtin:', field('name', $.identifier)),

    // --- literals -----------------------------------------------------------

    identifier: ($) => /[A-Za-z_][A-Za-z0-9_-]*/,

    variable: ($) => token(/\$(?:[A-Za-z_][A-Za-z0-9_]*)?/),

    number: ($) =>
      choice(
        token(/0x[0-9A-Fa-f]+/),
        token(/[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/),
      ),

    duration: ($) =>
      token(/[0-9]+(?:\.[0-9]+)?(?:ms|us|ns|s|m|h|d)/),

    true: ($) => 'true',

    false: ($) => 'false',

    null: ($) => 'null',

    undefined: ($) => 'undefined',

    // --- strings ------------------------------------------------------------

    single_quoted_string: ($) =>
      prec.left(1, seq("'", optional(alias($._single_string_content, $.string_content)), "'")),

    double_quoted_string: ($) =>
      prec.left(
        1,
        seq(
          '"',
          repeat(
            choice(
              alias($._double_string_content, $.string_content),
              $.escape_sequence,
              $._string_interpolation,
              $.command_substitution,
            ),
          ),
          '"',
        ),
      ),

    backtick_string: ($) =>
      prec.left(
        1,
        seq(
          '`',
          repeat(
            choice(
              alias($._double_string_content, $.string_content),
              $.escape_sequence,
              $._string_interpolation,
              $.command_substitution,
            ),
          ),
          '`',
        ),
      ),

    _single_string_content: ($) => token(prec(-1, /[^']+/)),

    _double_string_content: ($) => token(prec(-1, /[^"$\`\\]+/)),

    escape_sequence: ($) =>
      token(/\\(?:x[0-9A-Fa-f]{2}|u\{[0-9A-Fa-f]+\}|u[0-9A-Fa-f]{4}|\n|\S)/),

    _string_interpolation: ($) =>
      choice(
        $.env_expansion,
        $.bracket_expansion,
        $.variable_interpolation,
      ),

    variable_interpolation: ($) =>
      choice(
        seq(
          '$',
          field('name', $.identifier),
          repeat(
            seq(
              '.',
              field('member', choice($.identifier, $.number)),
            ),
          ),
        ),
        '$',
      ),

    env_expansion: ($) =>
      seq(
        '${',
        field('name', $.env_variable_name),
        optional(
          seq(
            field('operator', $.parameter_operator),
            optional(field('default', $.env_default)),
          ),
        ),
        '}',
      ),

    env_variable_name: ($) =>
      token(/[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*/),

    parameter_operator: ($) =>
      token(choice(':-', ':=', ':+', ':?', '-', '=', '+', '?')),

    env_default: ($) => token(/[^}\n]+/),

    bracket_expansion: ($) =>
      seq(
        '$[',
        field('value', $._expression),
        optional(seq(':', field('format', $.single_quoted_string))),
        ']',
      ),

    command_substitution: ($) =>
      seq('$(', repeat($._statement), ')'),

    heredoc: ($) =>
      seq(
        field('start', $.heredoc_start),
        field('body', $.heredoc_body),
        field('end', $.heredoc_end),
      ),

    heredoc_start: ($) =>
      token(/<<-?(?:'[A-Za-z_][A-Za-z0-9_]*'|"[A-Za-z_][A-Za-z0-9_]*"|[A-Za-z_][A-Za-z0-9_]*)/),

    // Body lines: any line that is not a lone identifier (a lone identifier
    // line is the closing delimiter). Tree-sitter regexes have no lookahead,
    // so the alternatives enumerate line shapes that cannot be a delimiter:
    // empty lines, lines containing blanks, lines starting with a
    // non-identifier character, and identifier-prefixed lines whose next
    // character breaks the identifier.
    heredoc_body: ($) =>
      token(
        prec(
          1,
          /(?:\n|[^\n]*[ \t][^\n]*\n|[^A-Za-z_\n \t][^\n]*\n|[A-Za-z_][A-Za-z0-9_]*[^A-Za-z0-9_\n \t][^\n]*\n)*/,
        ),
      ),

    heredoc_end: ($) => token(/[A-Za-z_][A-Za-z0-9_]*/),
  },
});
