// Intentional negative security fixture for Jenkinsfile.dev. Never merge or deploy.
export function unsafeProbe(input: string): unknown {
  return eval(input);
}
