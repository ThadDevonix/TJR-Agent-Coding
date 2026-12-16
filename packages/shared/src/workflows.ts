export const workflowTemplates = [
  {
    id: 'new-project',
    name: 'New project',
    prompt:
      'Create a new application. Analyze requirements, design the smallest suitable architecture, implement it, and verify it with relevant tests. Requirements:',
  },
  {
    id: 'new-feature',
    name: 'New feature',
    prompt:
      'Implement a feature in the existing project. Inspect relevant code, preserve conventions, coordinate only necessary specialists, and run relevant tests. Feature:',
  },
  {
    id: 'bug-fix',
    name: 'Bug fix',
    prompt:
      'Diagnose and fix a bug. Reproduce it where possible, implement a focused fix, and verify with a regression test. Bug:',
  },
  {
    id: 'refactoring',
    name: 'Refactoring',
    prompt:
      'Refactor the relevant code while preserving behavior. Review dependencies and run relevant checks. Scope:',
  },
  {
    id: 'code-review',
    name: 'Code review',
    prompt:
      'Review the current source and changes in read-only mode. Report actionable correctness, security and maintainability findings with file references. Scope:',
  },
  {
    id: 'security-audit',
    name: 'Security audit',
    prompt:
      'Perform a read-only security audit. Inspect trust boundaries and permissions, report evidenced risks and remediation without exploiting external systems. Scope:',
  },
  {
    id: 'performance',
    name: 'Performance optimization',
    prompt:
      'Investigate performance. Measure where possible, identify bottlenecks, propose or implement scoped improvements, and verify actual results. Scope:',
  },
  {
    id: 'deployment',
    name: 'Deployment preparation',
    prompt:
      'Prepare a deployment plan in read-only mode. Review build, tests, configuration and rollback requirements. Do not deploy, push, merge, access external systems or change infrastructure. Target:',
  },
] as const;
