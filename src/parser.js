import { DesmoError } from './errors.js';
import { tokenize } from './lexer.js';

const COMPARISON_OPS = new Set(['==', '!=', '<', '<=', '>', '>=']);
const COMPOUND_ASSIGN_OPS = new Map([
  ['ADD_ASSIGN', '+'],
  ['SUB_ASSIGN', '-'],
  ['MUL_ASSIGN', '*'],
  ['DIV_ASSIGN', '/'],
]);

function locOf(token) {
  return { line: token.line, col: token.col };
}

function describeToken(token) {
  if (!token) return 'end of file';
  switch (token.type) {
    case 'EOF':
      return 'end of file';
    case 'NEWLINE':
      return 'end of line';
    default:
      return `'${token.value}'`;
  }
}

/**
 * Recursive-descent parser for Desmoscript.
 * Produces a plain-object AST.
 */
export class Parser {
  constructor(source) {
    this.source = String(source);
    this.tokens = tokenize(this.source);
    this.pos = 0;
  }

  // ---------------------------------------------------------------- helpers

  peek(offset = 0) {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  at(type) {
    return this.peek().type === type;
  }

  consume() {
    const tok = this.peek();
    if (tok.type !== 'EOF') this.pos++;
    return tok;
  }

  match(type) {
    if (this.at(type)) return this.consume();
    return null;
  }

  expect(type, message) {
    if (this.at(type)) return this.consume();
    const tok = this.peek();
    throw new DesmoError(message || `Expected ${type.toLowerCase()}, found ${describeToken(tok)}.`, locOf(tok), 'E_PARSE');
  }

  error(token, message) {
    throw new DesmoError(message, locOf(token), 'E_PARSE');
  }

  skipSeparators() {
    while (this.at('NEWLINE') || this.at('SEMI')) this.consume();
  }

  skipNL() {
    while (this.at('NEWLINE')) this.consume();
  }

  skipNLBeforePlotClause() {
    let j = 0;
    while (this.peek(j).type === 'NEWLINE') j++;
    const tok = this.peek(j);
    if (tok.type === 'FOR' || tok.type === 'WHERE' || (tok.type === 'IDENT' && tok.value === 'with')) {
      this.skipNL();
      return true;
    }
    return false;
  }

  isSimpleAssignAhead(offset = 1) {
    const type = this.peek(offset).type;
    return type === 'ASSIGN' || COMPOUND_ASSIGN_OPS.has(type);
  }

  parseAssignedValue(targetTok) {
    const opTok = this.consume();
    this.skipNL();
    const right = this.parseExpr();
    if (opTok.type === 'ASSIGN') return right;
    return {
      type: 'Binary',
      op: COMPOUND_ASSIGN_OPS.get(opTok.type),
      left: { type: 'Identifier', name: targetTok.value, loc: locOf(targetTok) },
      right,
      loc: locOf(opTok),
    };
  }

  parseIndexedAssignedValue(targetTok, indexed) {
    if (this.at('EQ')) {
      this.error(this.peek(), "'==' compares values. Use '=' to edit an element.");
    }
    if (this.at('ASSIGN')) {
      this.consume();
      this.skipNL();
      return this.parseExpr();
    }
    if (COMPOUND_ASSIGN_OPS.has(this.peek().type)) {
      const opTok = this.consume();
      this.skipNL();
      const right = this.parseExpr();
      return {
        type: 'Binary',
        op: COMPOUND_ASSIGN_OPS.get(opTok.type),
        left: {
          type: 'Index',
          target: { type: 'Identifier', name: indexed.name, loc: indexed.nameLoc },
          index: indexed.index,
          index2: indexed.index2,
          loc: locOf(targetTok),
        },
        right,
        loc: locOf(opTok),
      };
    }
    this.expect('ASSIGN', `Expected '=' after '${targetTok.value}[...]'.`);
  }

  // ------------------------------------------------------------- statements

  parseProgram() {
    const statements = [];
    this.skipSeparators();
    while (!this.at('EOF')) {
      const stmt = this.parseStatement();
      statements.push(stmt);
      if (!this.at('EOF') && !this.at('NEWLINE') && !this.at('SEMI')) {
        this.error(this.peek(), `Expected a newline or ';' after the statement, found ${describeToken(this.peek())}.`);
      }
      this.skipSeparators();
    }
    return { type: 'Program', statements, loc: { line: 1, col: 1 } };
  }

  parseStatement() {
    const tok = this.peek();
    if (tok.type === 'LET') {
      this.consume();
      return this.parseLet(tok);
    }
    if (tok.type === 'FN') {
      this.consume();
      return this.parseFn(tok);
    }
    if (tok.type === 'SHAPE') {
      this.consume();
      return this.parseShape(tok);
    }
    if (tok.type === 'PLOT') {
      this.consume();
      return this.parsePlot(tok);
    }
    if (tok.type === 'TICK') {
      this.consume();
      return this.parseTick(tok);
    }
    if (tok.type === 'ACTION') {
      this.consume();
      return this.parseAction(tok);
    }
    if (tok.type === 'UPDATE') {
      this.consume();
      return this.parseUpdateBlock(tok);
    }
    if (tok.type === 'IDENT' && tok.value === 'grid') {
      this.consume();
      if (!this.at('LBRACE')) {
        this.error(this.peek(), "Expected '{' after 'grid'.");
      }
      return this.parseGrid(tok);
    }
    if (tok.type === 'IDENT' && tok.value === 'log' && this.isLogStatementStart()) {
      this.consume();
      return this.parseLog(tok);
    }
    if (tok.type === 'RETURN') {
      this.error(tok, "'return' can only be used inside a function block.");
    }
    if (tok.type === 'IDENT' && this.peek(1).type === 'LBRACKET') {
      this.consume();
      const target = this.parseIndexTarget(tok);
      const value = this.parseIndexedAssignedValue(tok, target);
      return {
        type: 'IndexAssignStmt',
        name: target.name,
        nameLoc: target.nameLoc,
        index: target.index,
        index2: target.index2,
        value,
        loc: locOf(tok),
      };
    }
    if (tok.type === 'IDENT' && this.peek(1).type === 'ASSIGN') {
      return this.parseLet(tok, true);
    }
    if (tok.type === 'IDENT' && COMPOUND_ASSIGN_OPS.has(this.peek(1).type)) {
      const nameTok = this.consume();
      const value = this.parseAssignedValue(nameTok);
      return {
        type: 'LetStmt',
        name: nameTok.value,
        nameLoc: locOf(nameTok),
        value,
        bare: true,
        loc: locOf(tok),
      };
    }
    if (tok.type === 'IDENT' && this.peek(1).type === 'EQ') {
      this.error(tok, "'==' compares values. To bind a value at the top level, use 'let name = value' or 'name = value'.");
    }
    if (tok.type === 'IDENT' && this.peek(1).type === 'LPAREN') {
      return this.parseCallStatement(null, tok, true);
    }
    if (tok.type === 'IDENT') {
      this.error(tok, `Expected 'let', 'fn', 'shape', 'plot', 'tick', 'action', 'update', 'grid', 'log', or '=' after '${tok.value}'.`);
    }
    this.error(tok, `Expected a statement ('let', 'fn', 'shape', 'plot', 'tick', 'action', 'update', 'grid', or 'log'), found ${describeToken(tok)}.`);
  }

  /** 'log' starts a debug statement unless it is an assignment or index target. */
  isLogStatementStart() {
    const next = this.peek(1).type;
    return next !== 'ASSIGN' && next !== 'EQ' && next !== 'LBRACKET';
  }

  parseLog(startTok) {
    if (this.at('EOF') || this.at('NEWLINE') || this.at('SEMI') || this.at('RBRACE')) {
      this.error(startTok, "'log' needs at least one value to log, like log x.");
    }
    const values = [this.parseExpr()];
    while (this.match('COMMA')) {
      this.skipNL();
      if (this.at('EOF') || this.at('NEWLINE') || this.at('SEMI') || this.at('RBRACE')) {
        this.error(this.peek(), "Expected a value after ',' in 'log'.");
      }
      values.push(this.parseExpr());
    }
    return { type: 'LogStmt', values, loc: locOf(startTok) };
  }

  parseIndexTarget(nameTok) {
    const lb = this.expect('LBRACKET', `Expected '[' after '${nameTok.value}'.`);
    this.skipNL();
    if (this.at('RBRACKET')) {
      this.error(lb, 'Matrix or vector indexing needs an index inside [ ].');
    }
    const index = this.parseExpr();
    this.skipNL();
    let index2 = null;
    if (this.match('COMMA')) {
      this.skipNL();
      if (this.at('RBRACKET')) {
        this.error(this.peek(), "Expected a column index after ','.");
      }
      index2 = this.parseExpr();
      this.skipNL();
    }
    this.expect('RBRACKET', "Expected ']' after the index.");
    return {
      name: nameTok.value,
      nameLoc: locOf(nameTok),
      index,
      index2,
      loc: locOf(nameTok),
    };
  }

  parseGrid(startTok) {
    this.expect('LBRACE', "Expected '{' after 'grid'.");
    const options = [];
    const skipOptionSeparators = () => {
      while (this.at('NEWLINE') || this.at('SEMI') || this.at('COMMA')) this.consume();
    };
    skipOptionSeparators();
    while (!this.at('RBRACE')) {
      if (this.at('EOF')) {
        this.error(startTok, "Unclosed grid block. Expected '}'.");
      }
      const keyTok = this.peek();
      if (keyTok.type !== 'IDENT') {
        this.error(keyTok, 'Expected a grid option like xMin = -10.');
      }
      this.consume();
      if (this.at('EQ')) {
        this.error(this.peek(), "Use a single '=' to set a grid option.");
      }
      this.expect('ASSIGN', `Expected '=' after grid option '${keyTok.value}'.`);
      this.skipNL();
      const value = this.parseExpr();
      options.push({ key: keyTok.value, keyLoc: locOf(keyTok), value, loc: locOf(keyTok) });
      if (!this.at('NEWLINE') && !this.at('SEMI') && !this.at('COMMA') && !this.at('RBRACE') && !this.at('EOF')) {
        this.error(
          this.peek(),
          `Expected a newline, ';', ',', or '}' after the grid option, found ${describeToken(this.peek())}.`,
        );
      }
      skipOptionSeparators();
    }
    this.expect('RBRACE', "Expected '}' to close the grid block.");
    return { type: 'GridStmt', options, loc: locOf(startTok) };
  }

  parseLet(startTok, bare = false) {
    const nameTok = this.expect('IDENT', "Expected a name after 'let'.");
    const eq = this.peek();
    if (eq.type === 'EQ') {
      this.error(eq, "Use a single '=' to bind a value; '==' compares values.");
    }
    this.expect('ASSIGN', `Expected '=' after '${nameTok.value}'.`);
    this.skipNL();
    const value = this.parseExpr();
    return {
      type: 'LetStmt',
      name: nameTok.value,
      nameLoc: locOf(nameTok),
      value,
      bare,
      loc: locOf(startTok),
    };
  }

  parseFn(startTok) {
    const nameTok = this.expect('IDENT', "Expected a function name after 'fn'.");
    this.expect('LPAREN', `Expected '(' after function name '${nameTok.value}'.`);
    const params = [];
    this.skipNL();
    if (!this.at('RPAREN')) {
      for (;;) {
        const p = this.expect('IDENT', 'Expected a parameter name.');
        params.push({ name: p.value, loc: locOf(p) });
        this.skipNL();
        if (this.match('COMMA')) {
          this.skipNL();
          if (this.at('RPAREN')) this.error(this.peek(), 'Trailing comma in parameter list.');
          continue;
        }
        break;
      }
    }
    this.expect('RPAREN', "Expected ')' after the parameter list.");

    if (this.match('ASSIGN')) {
      this.skipNL();
      const body = this.parseExpr();
      return {
        type: 'FnStmt',
        name: nameTok.value,
        nameLoc: locOf(nameTok),
        params,
        body: { kind: 'expr', expr: body },
        loc: locOf(startTok),
      };
    }

    if (this.match('LBRACE')) {
      const bindings = [];
      let result = null;
      this.skipSeparators();
      while (!this.at('RBRACE')) {
        if (this.at('EOF')) this.error(startTok, `Unclosed block for function '${nameTok.value}'. Expected '}'.`);
        if (this.at('LET')) {
          const letTok = this.consume();
          const binding = this.parseLet(letTok);
          bindings.push(binding);
          if (!this.at('NEWLINE') && !this.at('SEMI') && !this.at('RBRACE') && !this.at('EOF')) {
            this.error(this.peek(), `Expected a newline, ';', or '}' after the local let, found ${describeToken(this.peek())}.`);
          }
          this.skipSeparators();
          continue;
        }
        if (this.at('IDENT') && this.peek().value === 'log' && this.isLogStatementStart()) {
          this.error(this.peek(), "'log' can only be used at the top level or inside a tick loop, not inside a function block.");
        }
        if (this.at('RETURN')) {
          const retTok = this.consume();
          this.skipNL();
          result = this.parseExpr();
          this.skipSeparators();
          if (this.at('RETURN')) this.error(this.peek(), 'Only one return statement is allowed in a function block.');
          if (this.at('EOF')) {
            this.error(startTok, `Unclosed block for function '${nameTok.value}'. Expected '}'.`);
          }
          if (!this.at('RBRACE')) {
            this.error(this.peek(), `Nothing can follow 'return' in a function block; expected '}', found ${describeToken(this.peek())}.`);
          }
          void retTok;
          break;
        }
        this.error(this.peek(), "Inside a function block, use 'let name = value' or 'return expression'.");
      }
      this.expect('RBRACE', "Expected '}' to close the function block.");
      if (result === null) {
        this.error(startTok, `Function '${nameTok.value}' needs a 'return' statement.`);
      }
      return {
        type: 'FnStmt',
        name: nameTok.value,
        nameLoc: locOf(nameTok),
        params,
        body: { kind: 'block', bindings, result },
        loc: locOf(startTok),
      };
    }

    const tok = this.peek();
    this.error(tok, `Expected '=' or '{' after the parameters of '${nameTok.value}', found ${describeToken(tok)}.`);
  }

  parseShape(startTok) {
    const nameTok = this.expect('IDENT', "Expected a shape name after 'shape'.");
    this.expect('LPAREN', `Expected '(' after shape name '${nameTok.value}'.`);
    const params = [];
    this.skipNL();
    if (!this.at('RPAREN')) {
      for (;;) {
        const p = this.expect('IDENT', 'Expected a shape parameter name.');
        params.push({ name: p.value, loc: locOf(p) });
        this.skipNL();
        if (this.match('COMMA')) {
          this.skipNL();
          if (this.at('RPAREN')) this.error(this.peek(), 'Trailing comma in shape parameter list.');
          continue;
        }
        break;
      }
    }
    this.expect('RPAREN', "Expected ')' after the shape parameter list.");
    this.skipNL();
    this.expect('LBRACE', `Expected '{' after shape name '${nameTok.value}'.`);
    const body = [];
    this.skipSeparators();
    while (!this.at('RBRACE')) {
      if (this.at('EOF')) {
        this.error(startTok, `Unclosed block for shape '${nameTok.value}'. Expected '}'.`);
      }
      if (this.at('PLOT')) {
        const plotTok = this.consume();
        body.push(this.parsePlot(plotTok));
      } else if (this.at('IDENT') && this.peek(1).type === 'LPAREN') {
        body.push(this.parseCallStatement(null, this.peek(), true));
      } else {
        this.error(
          this.peek(),
          "Inside a shape block, use plot statements or shape calls like 'plot y = ...' or 'otherShape(...)'.",
        );
      }
      if (!this.at('NEWLINE') && !this.at('SEMI') && !this.at('RBRACE') && !this.at('EOF')) {
        this.error(
          this.peek(),
          `Expected a newline, ';', or '}' after the plot or shape call in shape '${nameTok.value}'.`,
        );
      }
      this.skipSeparators();
    }
    this.expect('RBRACE', `Expected '}' to close shape '${nameTok.value}'.`);
    return {
      type: 'ShapeStmt',
      name: nameTok.value,
      nameLoc: locOf(nameTok),
      params,
      body,
      loc: locOf(startTok),
    };
  }

  parseTick(startTok) {
    // Header: tick [name] [auto] [every <time>] [delay <time>] { ... }
    const OPTION_WORDS = new Set(['auto', 'every', 'delay']);
    let name = null;
    let nameLoc = null;
    if (this.at('IDENT') && !OPTION_WORDS.has(this.peek().value)) {
      const nameTok = this.consume();
      name = nameTok.value;
      nameLoc = locOf(nameTok);
    }

    let auto = false;
    let autoLoc = null;
    let every = null;
    let delay = null;
    for (;;) {
      const opt = this.peek();
      if (opt.type !== 'IDENT' || !OPTION_WORDS.has(opt.value)) break;
      this.consume();
      if (opt.value === 'auto') {
        if (auto) this.error(opt, "'auto' is already set on this tick loop.");
        auto = true;
        autoLoc = locOf(opt);
        continue;
      }
      const optionName = opt.value;
      const time = this.parseTimeOption(optionName);
      if (optionName === 'every') {
        if (every) this.error(opt, "'every' is already set on this tick loop.");
        every = time;
      } else {
        if (delay) this.error(opt, "'delay' is already set on this tick loop.");
        delay = time;
      }
    }

    this.skipNL();
    this.expect('LBRACE', `Expected '{' after the tick loop header.`);
    const body = [];
    this.skipSeparators();
    while (!this.at('RBRACE')) {
      if (this.at('EOF')) {
        this.error(startTok, "Unclosed tick loop. Expected '}'.");
      }
      if (this.at('LET')) {
        const letTok = this.consume();
        body.push(this.parseLet(letTok));
      } else if (this.at('IDENT') && this.peek().value === 'log' && this.isLogStatementStart()) {
        const logTok = this.consume();
        body.push(this.parseLog(logTok));
      } else if (this.at('IF')) {
        body.push(this.parseGuardedCallStatement());
      } else if (this.at('IDENT') && this.peek(1).type === 'LPAREN') {
        body.push(this.parseCallStatement());
      } else if (
        this.at('IDENT') &&
        this.peek().value === 'grid' &&
        this.peek(1).type === 'DOT' &&
        this.peek(2).type === 'IDENT' &&
        this.peek(3).type === 'ASSIGN'
      ) {
        const gridTok = this.consume();
        this.consume();
        const propTok = this.consume();
        this.consume();
        this.skipNL();
        const value = this.parseExpr();
        body.push({
          type: 'GridUpdateStmt',
          property: propTok.value,
          propertyLoc: locOf(propTok),
          value,
          loc: locOf(gridTok),
        });
      } else if (this.at('IDENT') && this.peek(1).type === 'LBRACKET') {
        const target = this.consume();
        const indexed = this.parseIndexTarget(target);
        const value = this.parseIndexedAssignedValue(target, indexed);
        body.push({
          type: 'IndexAssignStmt',
          name: indexed.name,
          nameLoc: indexed.nameLoc,
          index: indexed.index,
          index2: indexed.index2,
          value,
          loc: locOf(target),
        });
      } else if (this.at('IDENT') && this.isSimpleAssignAhead()) {
        const target = this.consume();
        const value = this.parseAssignedValue(target);
        body.push({
          type: 'UpdateStmt',
          name: target.value,
          nameLoc: locOf(target),
          value,
          loc: locOf(target),
        });
      } else if (this.at('IDENT') && this.peek(1).type === 'EQ') {
        this.error(this.peek(), "'==' compares values. Use '=' to update a variable.");
      } else if (this.at('RETURN')) {
        this.error(this.peek(), "'return' can only be used inside a function block.");
      } else {
        this.error(
          this.peek(),
          "Inside a tick loop, use 'name = value' to update a variable, 'let name = value' for a temporary, 'log value' to debug, or 'name()' to call an update block.",
        );
      }
      if (!this.at('NEWLINE') && !this.at('SEMI') && !this.at('RBRACE') && !this.at('EOF')) {
        this.error(
          this.peek(),
          `Expected a newline, ';', or '}' after the tick statement, found ${describeToken(this.peek())}.`,
        );
      }
      this.skipSeparators();
    }
    this.expect('RBRACE', "Expected '}' to close the tick loop.");
    return {
      type: 'TickStmt',
      name,
      nameLoc,
      auto,
      autoLoc,
      every,
      delay,
      body,
      loc: locOf(startTok),
    };
  }

  parseAction(startTok) {
    const nameTok = this.expect('IDENT', "Expected an action name after 'action'.");
    this.skipNL();
    this.expect('LBRACE', `Expected '{' after action name '${nameTok.value}'.`);
    const body = [];
    this.skipSeparators();
    while (!this.at('RBRACE')) {
      if (this.at('EOF')) {
        this.error(startTok, "Unclosed action. Expected '}'.");
      }
      if (this.at('LET')) {
        const letTok = this.consume();
        body.push(this.parseLet(letTok));
      } else if (this.at('IDENT') && this.peek().value === 'log' && this.isLogStatementStart()) {
        const logTok = this.consume();
        body.push(this.parseLog(logTok));
      } else if (this.at('IF')) {
        body.push(this.parseGuardedCallStatement());
      } else if (this.at('IDENT') && this.peek(1).type === 'LPAREN') {
        body.push(this.parseCallStatement());
      } else if (
        this.at('IDENT') &&
        this.peek().value === 'grid' &&
        this.peek(1).type === 'DOT' &&
        this.peek(2).type === 'IDENT' &&
        this.peek(3).type === 'ASSIGN'
      ) {
        const gridTok = this.consume();
        this.consume();
        const propTok = this.consume();
        this.consume();
        this.skipNL();
        const value = this.parseExpr();
        body.push({
          type: 'GridUpdateStmt',
          property: propTok.value,
          propertyLoc: locOf(propTok),
          value,
          loc: locOf(gridTok),
        });
      } else if (this.at('IDENT') && this.peek(1).type === 'LBRACKET') {
        const target = this.consume();
        const indexed = this.parseIndexTarget(target);
        const value = this.parseIndexedAssignedValue(target, indexed);
        body.push({
          type: 'IndexAssignStmt',
          name: indexed.name,
          nameLoc: indexed.nameLoc,
          index: indexed.index,
          index2: indexed.index2,
          value,
          loc: locOf(target),
        });
      } else if (this.at('IDENT') && this.isSimpleAssignAhead()) {
        const target = this.consume();
        const value = this.parseAssignedValue(target);
        body.push({
          type: 'UpdateStmt',
          name: target.value,
          nameLoc: locOf(target),
          value,
          loc: locOf(target),
        });
      } else if (this.at('IDENT') && this.peek(1).type === 'EQ') {
        this.error(this.peek(), "'==' compares values. Use '=' to update a variable inside an action.");
      } else if (this.at('RETURN')) {
        this.error(this.peek(), "'return' can only be used inside a function block.");
      } else {
        this.error(
          this.peek(),
          "Inside an action, use 'name = value' to update a variable, 'let name = value' for a temporary, 'log value' to debug, or 'name()' to call an update block.",
        );
      }
      if (!this.at('NEWLINE') && !this.at('SEMI') && !this.at('RBRACE') && !this.at('EOF')) {
        this.error(
          this.peek(),
          `Expected a newline, ';', or '}' after the action statement, found ${describeToken(this.peek())}.`,
        );
      }
      this.skipSeparators();
    }
    this.expect('RBRACE', "Expected '}' to close the action.");
    return {
      type: 'ActionStmt',
      name: nameTok.value,
      nameLoc: locOf(nameTok),
      body,
      loc: locOf(startTok),
    };
  }

  parseUpdateBlock(startTok) {
    const nameTok = this.expect('IDENT', "Expected an update block name after 'update'.");
    this.skipNL();
    this.expect('LBRACE', `Expected '{' after update block name '${nameTok.value}'.`);
    const body = [];
    this.skipSeparators();
    while (!this.at('RBRACE')) {
      if (this.at('EOF')) {
        this.error(startTok, "Unclosed update block. Expected '}'.");
      }
      if (this.at('LET')) {
        this.error(
          this.peek(),
          "Update blocks only contain variable updates like 'a = a + 1'; local 'let' values are not supported.",
        );
      } else if (this.at('IDENT') && this.peek(1).type === 'LBRACKET') {
        const target = this.consume();
        const indexed = this.parseIndexTarget(target);
        const value = this.parseIndexedAssignedValue(target, indexed);
        body.push({
          type: 'IndexAssignStmt',
          name: indexed.name,
          nameLoc: indexed.nameLoc,
          index: indexed.index,
          index2: indexed.index2,
          value,
          loc: locOf(target),
        });
      } else if (this.at('IDENT') && this.isSimpleAssignAhead()) {
        const target = this.consume();
        const value = this.parseAssignedValue(target);
        body.push({
          type: 'UpdateStmt',
          name: target.value,
          nameLoc: locOf(target),
          value,
          loc: locOf(target),
        });
      } else if (this.at('IDENT') && this.peek(1).type === 'LPAREN') {
        this.error(this.peek(), "Update blocks cannot call other update blocks. Put all updates in this block.");
      } else if (this.at('IDENT') && this.peek(1).type === 'EQ') {
        this.error(this.peek(), "'==' compares values. Use '=' to update a variable inside an update block.");
      } else if (this.at('RETURN')) {
        this.error(this.peek(), "'return' can only be used inside a function block.");
      } else {
        this.error(
          this.peek(),
          "Inside an update block, use 'name = value' to update a variable. Colors, grid settings, local lets, and logs are not allowed in update blocks.",
        );
      }
      if (!this.at('NEWLINE') && !this.at('SEMI') && !this.at('RBRACE') && !this.at('EOF')) {
        this.error(
          this.peek(),
          `Expected a newline, ';', or '}' after the update block statement, found ${describeToken(this.peek())}.`,
        );
      }
      this.skipSeparators();
    }
    this.expect('RBRACE', "Expected '}' to close the update block.");
    return {
      type: 'UpdateBlockStmt',
      name: nameTok.value,
      nameLoc: locOf(nameTok),
      body,
      loc: locOf(startTok),
    };
  }

  parseGuardedCallStatement() {
    const ifTok = this.consume();
    this.skipNL();
    const guard = this.parseExpr();
    this.skipNL();
    if (!this.at('THEN')) {
      this.error(
        this.peek(),
        `Expected 'then' after the condition of 'if', found ${describeToken(this.peek())}. For one variable, write 'name = if condition then value else oldValue'.`,
      );
    }
    this.consume();
    this.skipNL();
    if (!(this.at('IDENT') && this.peek(1).type === 'LPAREN')) {
      this.error(
        this.peek(),
        "After 'then' in a conditional update, call an update block like reset(). For one variable, write 'name = if condition then value else oldValue'.",
      );
    }
    return this.parseCallStatement(guard, ifTok);
  }

  parseCallStatement(guard = null, startTok = null, allowArgs = false) {
    const nameTok = this.expect('IDENT', "Expected an update block or shape name to call.");
    this.expect('LPAREN', `Expected '(' after '${nameTok.value}' to call it.`);
    this.skipNL();
    const args = [];
    if (!this.at('RPAREN')) {
      if (!allowArgs) {
        this.error(
          this.peek(),
          `Update blocks do not take arguments. Call '${nameTok.value}' with empty parentheses, like ${nameTok.value}().`,
        );
      }
      for (;;) {
        args.push(this.parseExpr());
        this.skipNL();
        if (this.match('COMMA')) {
          this.skipNL();
          if (this.at('RPAREN')) this.error(this.peek(), "Expected an argument after ','.");
          continue;
        }
        break;
      }
    }
    this.expect('RPAREN', `Expected ')' after the arguments to '${nameTok.value}'.`);
    return {
      type: 'CallStmt',
      name: nameTok.value,
      nameLoc: locOf(nameTok),
      guard,
      args,
      loc: locOf(startTok || nameTok),
    };
  }

  parseTimeOption(optionName) {
    const tok = this.peek();
    if (tok.type !== 'NUMBER') {
      this.error(tok, `Expected a time after '${optionName}', like ${optionName} 100 ms.`);
    }
    this.consume();
    let ms = Number(tok.value);
    const unitTok = this.peek();
    if (unitTok.type === 'IDENT' && (unitTok.value === 'ms' || unitTok.value === 's')) {
      this.consume();
      if (unitTok.value === 's') ms *= 1000;
    }
    if (!Number.isFinite(ms)) {
      throw new DesmoError(`The time '${tok.value}' is too large for Desmos.`, locOf(tok), 'E_NUMBER');
    }
    if (ms < 0) {
      this.error(tok, `'${optionName}' needs a time of zero or more milliseconds.`);
    }
    return { ms, loc: locOf(tok) };
  }

  parsePlot(startTok) {
    this.skipNL();
    if (this.at('EOF') || this.at('NEWLINE') || this.at('SEMI')) {
      this.error(startTok, "'plot' needs an expression, equation, or inequality after it.");
    }
    const left = this.parseExpr();
    let primary = left;
    if (this.match('ASSIGN')) {
      this.skipNL();
      const right = this.parseExpr();
      primary = { type: 'Equation', left, right, loc: locOf(startTok) };
    }

    const fors = [];
    let where = null;
    for (;;) {
      this.skipNLBeforePlotClause();
      if (this.at('FOR')) {
        if (where) this.error(this.peek(), "A plot cannot use both 'where' and 'for'.");
        this.consume();
        for (;;) {
          this.skipNL();
          const nameTok = this.expect('IDENT', "Expected a variable name after 'for' or ','.");
          this.expect('IN', `Expected 'in' after 'for ${nameTok.value}'.`);
          this.skipNL();
          const iterable = this.parseExpr();
          fors.push({ name: nameTok.value, nameLoc: locOf(nameTok), iterable, loc: locOf(nameTok) });
          if (this.match('COMMA')) continue;
          break;
        }
      } else if (this.at('WHERE')) {
        if (where) this.error(this.peek(), "Only one 'where' clause is allowed on a plot.");
        if (fors.length) this.error(this.peek(), "A plot cannot use both 'where' and 'for'.");
        this.consume();
        this.skipNL();
        where = this.parseExpr();
      } else {
        break;
      }
    }

    this.skipNLBeforePlotClause();
    let style = [];
    if (this.at('IDENT') && this.peek().value === 'with') {
      const withTok = this.consume();
      style = this.parsePlotStyle(withTok);
    }

    return { type: 'PlotStmt', primary, fors, where, style, loc: locOf(startTok) };
  }

  parsePlotStyle(withTok) {
    const STYLE_KEYS = new Set([
      'color',
      'fill',
      'fillOpacity',
      'outline',
      'lineOpacity',
      'width',
      'lineWidth',
      'pointSize',
      'pointOpacity',
      'lineStyle',
      'visible',
      'draggable',
      'clickable',
      'action',
    ]);
    const options = [];
    for (;;) {
      const keyTok = this.peek();
      if (keyTok.type !== 'IDENT' && keyTok.type !== 'ACTION') {
        this.error(keyTok, "Expected a style option after 'with', like color = accent.");
      }
      if (!STYLE_KEYS.has(keyTok.value)) {
        this.error(
          keyTok,
          `Unknown plot style '${keyTok.value}'. Use color, fill, outline, width, pointSize, pointOpacity, lineStyle, visible, draggable, clickable, or action.`,
        );
      }
      this.consume();
      this.match('ASSIGN');
      const value = this.parseExpr();
      options.push({ key: keyTok.value, keyLoc: locOf(keyTok), value });
      if (this.match('COMMA')) {
        this.skipNL();
        if (this.at('EOF') || this.at('SEMI')) {
          this.error(this.peek(), "Expected another style option after ','.");
        }
        continue;
      }
      break;
    }
    void withTok;
    return options;
  }

  // ------------------------------------------------------------ expressions

  parseExpr() {
    return this.parseOr();
  }

  parseOr() {
    let left = this.parseAnd();
    while (this.at('OR')) {
      const opTok = this.consume();
      this.skipNL();
      const right = this.parseAnd();
      left = { type: 'Logical', op: 'or', left, right, loc: locOf(opTok) };
    }
    return left;
  }

  parseAnd() {
    let left = this.parseNot();
    while (this.at('AND')) {
      const opTok = this.consume();
      this.skipNL();
      const right = this.parseNot();
      left = { type: 'Logical', op: 'and', left, right, loc: locOf(opTok) };
    }
    return left;
  }

  parseNot() {
    if (this.at('NOT')) {
      const tok = this.consume();
      this.skipNL();
      const operand = this.parseNot();
      return { type: 'Unary', op: 'not', operand, loc: locOf(tok) };
    }
    return this.parseComparison();
  }

  parseComparison() {
    const first = this.parseRange();
    const ops = [];
    const operands = [first];
    while (COMPARISON_OPS.has(this.peek().value) && this.peek().type !== 'EOF') {
      const opTok = this.consume();
      this.skipNL();
      const rhs = this.parseRange();
      ops.push(opTok.value);
      operands.push(rhs);
    }
    if (ops.length === 0) return first;
    if (ops.length === 1) {
      return { type: 'Compare', op: ops[0], left: operands[0], right: operands[1], loc: first.loc };
    }
    if (ops.some((op) => op === '==' || op === '!=')) {
      this.error(
        { line: first.loc.line, col: first.loc.col },
        "Equality cannot be chained. Use 'and', for example: a == b and b == c.",
      );
    }
    const ascending = ops[0] === '<' || ops[0] === '<=';
    for (const op of ops) {
      const isAscending = op === '<' || op === '<=';
      if (isAscending !== ascending) {
        this.error(
          { line: first.loc.line, col: first.loc.col },
          'Chained comparisons must all point in the same direction (for example: 0 <= x <= 1).',
        );
      }
    }
    return { type: 'CompareChain', operands, ops, loc: first.loc };
  }

  parseRange() {
    const start = this.parseAdd();
    if (!this.at('RANGE')) return start;
    this.consume();
    this.skipNL();
    const end = this.parseAdd();
    let step = null;
    if (this.at('RANGE')) {
      this.consume();
      this.skipNL();
      step = this.parseAdd();
    }
    return { type: 'Range', start, end, step, loc: start.loc };
  }

  parseAdd() {
    let left = this.parseMul();
    while (this.at('PLUS') || this.at('MINUS')) {
      const opTok = this.consume();
      this.skipNL();
      const right = this.parseMul();
      left = { type: 'Binary', op: opTok.value, left, right, loc: locOf(opTok) };
    }
    return left;
  }

  parseMul() {
    let left = this.parseUnary();
    while (this.at('STAR') || this.at('SLASH') || this.at('PERCENT')) {
      const opTok = this.consume();
      this.skipNL();
      const right = this.parseUnary();
      left = { type: 'Binary', op: opTok.type === 'PERCENT' ? '%' : opTok.value, left, right, loc: locOf(opTok) };
    }
    return left;
  }

  parseUnary() {
    if (this.at('PLUS') || this.at('MINUS')) {
      const opTok = this.consume();
      this.skipNL();
      const operand = this.parseUnary();
      return { type: 'Unary', op: opTok.value, operand, loc: locOf(opTok) };
    }
    return this.parsePower();
  }

  parsePower() {
    const base = this.parsePostfix();
    if (this.at('CARET')) {
      this.consume();
      this.skipNL();
      const exponent = this.parseUnary();
      return { type: 'Binary', op: '^', left: base, right: exponent, loc: base.loc };
    }
    return base;
  }

  parsePostfix() {
    let expr = this.parsePrimary();
    for (;;) {
      if (this.at('LPAREN')) {
        const lp = this.consume();
        if (expr.type !== 'Identifier') {
          this.error(lp, 'Only named functions can be called. Desmos functions are not values.');
        }
        const args = [];
        this.skipNL();
        if (!this.at('RPAREN')) {
          for (;;) {
            args.push(this.parseExpr());
            this.skipNL();
            if (this.match('COMMA')) {
              this.skipNL();
              if (this.at('RPAREN')) this.error(this.peek(), "Expected an argument after ','.");
              continue;
            }
            break;
          }
        }
        this.expect('RPAREN', `Expected ')' after the arguments to '${expr.name}'.`);
        expr = { type: 'Call', callee: expr, args, loc: expr.loc };
        continue;
      }
      if (this.at('LBRACKET')) {
        const lb = this.consume();
        this.skipNL();
        if (this.at('RBRACKET')) this.error(lb, 'List indexing needs an index or condition inside [ ].');
        const index = this.parseExpr();
        this.skipNL();
        let index2 = null;
        if (this.match('COMMA')) {
          this.skipNL();
          if (this.at('RBRACKET')) {
            this.error(this.peek(), "Expected a column index after ','.");
          }
          index2 = this.parseExpr();
          this.skipNL();
        }
        this.expect('RBRACKET', "Expected ']' after the index.");
        expr = { type: 'Index', target: expr, index, index2, loc: expr.loc };
        continue;
      }
      if (this.at('DOT')) {
        this.consume();
        const prop = this.expect('IDENT', "Expected 'x', 'y', or 'z' after '.'.");
        expr = { type: 'Member', object: expr, property: prop.value, propLoc: locOf(prop), loc: expr.loc };
        continue;
      }
      break;
    }
    return expr;
  }

  parsePrimary() {
    const tok = this.peek();

    if (tok.type === 'NUMBER') {
      this.consume();
      return { type: 'Number', raw: tok.value, value: Number(tok.value), loc: locOf(tok) };
    }
    if (tok.type === 'TRUE' || tok.type === 'FALSE') {
      this.consume();
      return { type: 'Bool', value: tok.type === 'TRUE', loc: locOf(tok) };
    }
    if (tok.type === 'IDENT') {
      this.consume();
      return { type: 'Identifier', name: tok.value, loc: locOf(tok) };
    }
    if (tok.type === 'IF') {
      return this.parseIfExpr();
    }
    if (tok.type === 'LPAREN') {
      this.consume();
      this.skipNL();
      if (this.at('RPAREN')) this.error(tok, 'Empty parentheses are not an expression.');
      const first = this.parseExpr();
      this.skipNL();
      if (this.match('COMMA')) {
        const coords = [first];
        for (;;) {
          this.skipNL();
          if (this.at('RPAREN')) this.error(this.peek(), "Expected a coordinate after ','.");
          coords.push(this.parseExpr());
          this.skipNL();
          if (this.match('COMMA')) continue;
          break;
        }
        this.expect('RPAREN', "Expected ')' after the point coordinates.");
        return { type: 'Point', coords, loc: locOf(tok) };
      }
      this.expect('RPAREN', "Expected ')' to close the parentheses.");
      return first;
    }
    if (tok.type === 'LBRACKET') {
      this.consume();
      this.skipNL();
      if (this.at('RBRACKET')) {
        this.error(tok, 'Empty lists are not supported. Write at least one element, like [0] or 1..10.');
      }
      const first = this.parseExpr();
      this.skipNL();

      if (this.at('FOR')) {
        this.consume();
        const clauses = [];
        for (;;) {
          this.skipNL();
          const nameTok = this.expect('IDENT', "Expected a variable name after 'for' or ','.");
          this.expect('IN', `Expected 'in' after '${nameTok.value}'.`);
          this.skipNL();
          const iterable = this.parseExpr();
          clauses.push({ name: nameTok.value, nameLoc: locOf(nameTok), iterable, loc: locOf(nameTok) });
          this.skipNL();
          if (this.match('COMMA')) continue;
          break;
        }
        this.expect('RBRACKET', "Expected ']' to close the list comprehension.");
        return { type: 'ListComp', body: first, clauses, loc: locOf(tok) };
      }

      if (this.match('COMMA')) {
        const elements = [first];
        for (;;) {
          this.skipNL();
          if (this.at('RBRACKET')) this.error(this.peek(), "Expected a list element after ','.");
          elements.push(this.parseExpr());
          this.skipNL();
          if (this.match('COMMA')) continue;
          break;
        }
        this.expect('RBRACKET', "Expected ']' to close the list.");
        return { type: 'ListLiteral', elements, loc: locOf(tok) };
      }

      this.expect('RBRACKET', "Expected ',', 'for', or ']' in the list.");
      if (first.type === 'Range') return first;
      return { type: 'ListLiteral', elements: [first], loc: locOf(tok) };
    }

    this.error(tok, `Expected an expression, found ${describeToken(tok)}.`);
  }

  parseIfExpr() {
    const ifTok = this.expect('IF');
    this.skipNL();
    const cond = this.parseExpr();
    this.skipNL();
    if (!this.at('THEN')) {
      this.error(this.peek(), `Expected 'then' after the condition of 'if', found ${describeToken(this.peek())}.`);
    }
    this.consume();
    this.skipNL();
    const thenExpr = this.parseExpr();
    this.skipNL();
    if (!this.at('ELSE')) {
      this.error(this.peek(), `Expected 'else' after the 'then' branch, found ${describeToken(this.peek())}. Every 'if' needs an 'else' value.`);
    }
    this.consume();
    this.skipNL();
    const elseExpr = this.parseExpr();
    return { type: 'If', cond, then: thenExpr, else: elseExpr, loc: locOf(ifTok) };
  }
}

/** Parse Desmoscript source into an AST. Throws DesmoError on invalid syntax. */
export function parse(source) {
  return new Parser(source).parseProgram();
}
