// Deliberate differences from the reference ROM, all of them, in this one reviewed list. Each entry names one
// case (or "boot"), one field as the log prints it (for example 'screen', 'report', 'var.RAMTOP') and why.
//   { case: 'boot', field: 'screen', reason: 'our own start-up message' },
// Allowed differences are counted in the log summary. No wildcards.
"use strict";

export default [
  { case: 'io-cat-syntax-bare', field: 'report', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'screen', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'attrs', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.ERR_NR', reason: "F8 fit only (tests/fpga-f8-fit.mjs, rom-compare-f8): the F8 machine has the command banks but no storage part, so plain CAT answers 'Invalid I/O device' instead of listing files (fpga/F8_BRIEF.md 2.1); the commands fit lists them" },
  { case: 'io-cat-syntax-bare', field: 'var.OLDPPC', reason: "F8 fit only (tests/fpga-f8-fit.mjs, rom-compare-f8): the F8 machine has the command banks but no storage part, so plain CAT answers 'Invalid I/O device' instead of listing files (fpga/F8_BRIEF.md 2.1); the commands fit lists them" },
  { case: 'io-cat-syntax-bare', field: 'var.OSPPC', reason: "F8 fit only (tests/fpga-f8-fit.mjs, rom-compare-f8): the F8 machine has the command banks but no storage part, so plain CAT answers 'Invalid I/O device' instead of listing files (fpga/F8_BRIEF.md 2.1); the commands fit lists them" },
  { case: 'io-cat-syntax-bare', field: 'var.FLAGS', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.TV_FLAG', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.NSPPC', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.PPC', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.NXTLIN', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.K_CUR', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.X_PTR', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.WORKSP', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.STKBOT', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.STKEND', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.ECHO_E', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.DF_CC', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.DF_CCL', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.S_POSN', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'var.SPOSNL', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
  { case: 'io-cat-syntax-bare', field: 'ay', reason: "plain CAT is accepted and lists the files (owner's decision 17, 2026-12-04, STEP_E_PLAN.md); stock refuses it as a syntax error" },
];
