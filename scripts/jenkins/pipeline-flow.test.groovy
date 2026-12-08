def pipelineFile = new File(args ? args[0] : 'Jenkinsfile.dev')
def runPipeline = { int discoveryCode, boolean timer, boolean prepareFails, String requestedPr = null ->
    def stages = []
    def commands = []
    def environment = [:]
    def build = new Expando(result: 'SUCCESS', description: '')
    build.getBuildCauses = { String type -> timer ? [[type: type]] : [] }
    int archives = 0
    int credentials = 0
    def binding = new Binding([
        params: [NOMOR_PR: requestedPr != null ? requestedPr : (timer ? '' : '11')], env: environment,
        currentBuild: build, scm: 'test-scm',
        disableConcurrentBuilds: { -> null }, logRotator: { Map m -> m },
        buildDiscarder: { Object value -> value }, cron: { String value -> value },
        pipelineTriggers: { List value -> value }, parameters: { List value -> value },
        string: { Map m -> m }, booleanParam: { Map m -> m }, properties: { List value -> },
        node: { Closure body -> body() }, timestamps: { Closure body -> body() },
        timeout: { Map options, Closure body -> body() },
        stage: { String name, Closure body -> stages << name; body() },
        isUnix: { -> false }, checkout: { Object value -> [GIT_COMMIT: 'a' * 40] },
        dir: { String name, Closure body -> body() }, deleteDir: { -> },
        echo: { String value -> }, error: { String message -> throw new RuntimeException(message) },
        fileExists: { String name -> true },
        archiveArtifacts: { Map options -> archives++ },
        withCredentials: { List entries, Closure body -> credentials++; body() },
        withEnv: { List entries, Closure body -> body() },
        bat: { Object options ->
            String command = options instanceof Map ? options.script : options
            commands << command
            if (options instanceof Map && options.returnStatus) return discoveryCode
            if (options instanceof Map && options.returnStdout) return 'test discovery description'
            if (prepareFails && command.contains('check.mjs prepare')) throw new RuntimeException('prepare failed')
            return null
        }
    ])
    Exception failure = null
    try { new GroovyShell(binding).evaluate(pipelineFile) }
    catch (Exception error) { failure = error }
    [stages: stages, commands: commands, env: environment, build: build,
     archives: archives, credentials: credentials, failure: failure]
}

for (boolean timer : [false, true]) {
    def stopped = runPipeline(3, timer, false)
    assert stopped.failure == null
    assert stopped.build.result == 'NOT_BUILT'
    assert stopped.stages == ['Siapkan pipeline', 'Cari PR menuju development atau main']
    assert stopped.commands.count { it == 'node scripts/pr/cleanup.mjs' } == 2
    assert !stopped.commands.any { it.contains('check.mjs') || it.contains('npm.cmd ci') || it.contains('finalize.mjs') }
    assert stopped.archives == 1
    assert stopped.credentials == 1
    assert stopped.env.PR_FORCE_RESCAN == (timer ? 'false' : 'true')
}
println 'PASS: unchanged/no eligible PR exits before tools, source, or credentials; cleanup and archive still run'

def ready = runPipeline(0, false, false)
assert ready.failure == null
assert ready.stages.containsAll(['Ambil kode PR', 'Build development', 'STRIDE Database', 'Simpan hasil PR'])
assert ready.commands.any { it.contains('check.mjs stride') }
assert ready.commands.any { it.contains('finalize.mjs') }
assert ready.credentials == 3
assert ready.archives == 1
println 'PASS: a ready PR still executes all mandatory checks'

def combinedCause = runPipeline(0, true, false, '21')
assert combinedCause.env.PR_NUMBER == '21'
assert combinedCause.env.PR_FORCE_RESCAN == 'true'
println 'PASS: an explicit PR number wins when a scheduled trigger joins the manual queue item'

def invalid = runPipeline(2, false, false)
assert invalid.failure != null
assert invalid.stages == ['Siapkan pipeline', 'Cari PR menuju development atau main']
assert invalid.archives == 1
assert invalid.credentials == 1
println 'PASS: discovery errors stop checks and still archive reports'

def preparationError = runPipeline(0, false, true)
assert preparationError.failure?.message == 'prepare failed'
assert !preparationError.stages.contains('Infrastructure Configuration')
assert preparationError.credentials == 1
assert preparationError.archives == 1
assert preparationError.commands.last() == 'node scripts/pr/cleanup.mjs'
println 'PASS: source errors remain fatal and cleanup still runs'
