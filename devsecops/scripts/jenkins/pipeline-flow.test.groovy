def pipelineFile = new File(args ? args[0] : 'Jenkinsfile.dev')
def runPipeline = { int discoveryCode, boolean timer, boolean prepareFails, boolean testFails = false, boolean policyFails = false, String failedCheck = '', int checkExitCode = 1 ->
    def stages = []
    def commands = []
    def environment = [:]
    def build = new Expando(result: 'SUCCESS', description: '')
    build.getBuildCauses = { String type -> timer ? [[type: type]] : [] }
    int archives = 0
    int credentials = 0
    def binding = new Binding([
        params: [NOMOR_PR: '11'], env: environment,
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
            if (testFails && command.contains('npm.cmd run test:segmentation')) throw new RuntimeException('segmentation failed')
            if (policyFails && command.contains('npm.cmd run ci:network-policy')) throw new RuntimeException('network policy failed')
            if (failedCheck && command == "node devsecops/scripts/pr/check.mjs ${failedCheck}") {
                throw new RuntimeException("${failedCheck} exited ${checkExitCode}")
            }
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
    assert stopped.commands.count { it == 'node devsecops/scripts/pr/cleanup.mjs' } == 2
    assert !stopped.commands.any { it.contains('check.mjs') || it.contains('npm.cmd ci') || it.contains('finalize.mjs') }
    assert stopped.archives == 1
    assert stopped.credentials == 0
    assert stopped.env.PR_FORCE_RESCAN == (timer ? 'false' : 'true')
}
println 'PASS: unchanged/no eligible PR exits before tools, source, or credentials; cleanup and archive still run'

def ready = runPipeline(0, false, false)
assert ready.failure == null
assert ready.stages.containsAll(['Ambil kode PR', 'Build development', 'Staging PR dan DAST pasif', 'STRIDE Database', 'Simpan hasil PR'])
assert ready.stages.indexOf('Container Image Scanning - Trivy') < ready.stages.indexOf('Staging PR dan DAST pasif')
assert ready.stages.indexOf('Staging PR dan DAST pasif') < ready.stages.indexOf('STRIDE Database')
assert ready.commands.any { it.contains('check.mjs stride') }
assert ready.commands.any { it.contains('npm.cmd run test:app') }
assert ready.commands.any { it.contains('npm.cmd run test:segmentation') }
assert ready.commands.any { it.contains('finalize.mjs') }
assert ready.credentials == 1
assert ready.archives == 1
println 'PASS: a ready PR still executes all mandatory checks'

def invalid = runPipeline(2, false, false)
assert invalid.failure != null
assert invalid.stages == ['Siapkan pipeline', 'Cari PR menuju development atau main']
assert invalid.archives == 1
assert invalid.credentials == 0
println 'PASS: discovery errors stop checks and still archive reports'

def preparationError = runPipeline(0, false, true)
assert preparationError.failure?.message == 'prepare failed'
assert !preparationError.stages.contains('Infrastructure Configuration')
assert preparationError.credentials == 0
assert preparationError.archives == 1
assert preparationError.commands.last() == 'node devsecops/scripts/pr/cleanup.mjs'
println 'PASS: source errors remain fatal and cleanup still runs'

def segmentationError = runPipeline(0, false, false, true)
assert segmentationError.failure?.message == 'segmentation failed'
assert !segmentationError.stages.contains('Build development')
assert segmentationError.credentials == 0
assert segmentationError.archives == 1
assert segmentationError.commands.last() == 'node devsecops/scripts/pr/cleanup.mjs'
println 'PASS: segmentation test failure stops build and database credential binding'

def policyError = runPipeline(0, false, false, false, true)
assert policyError.failure?.message == 'network policy failed'
assert !policyError.stages.contains('Build development')
assert policyError.credentials == 0
assert policyError.archives == 1
assert policyError.commands.last() == 'node devsecops/scripts/pr/cleanup.mjs'
println 'PASS: network policy failure stops build and database credential binding'

def checksAndNextStages = [
    secrets: 'Infrastructure Configuration',
    infra: 'Dependency Audit',
    audit: 'SAST OWASP Top 10',
    sast: 'Build development',
    image: 'Staging PR dan DAST pasif',
    dast: 'STRIDE Database'
]
checksAndNextStages.each { check, nextStage ->
    [1, 2].each { exitCode ->
        def rejected = runPipeline(0, false, false, false, false, check, exitCode)
        assert rejected.failure?.message == "${check} exited ${exitCode}"
        assert !rejected.stages.contains(nextStage)
        assert !rejected.stages.contains('Simpan hasil PR')
        assert rejected.credentials == 0
        assert rejected.archives == 1
        assert rejected.commands.any { it.contains('finalize.mjs') }
        assert rejected.commands.last() == 'node devsecops/scripts/pr/cleanup.mjs'
    }
}
println 'PASS: all security stages stop on blocked findings and scanner errors; reports are archived'
