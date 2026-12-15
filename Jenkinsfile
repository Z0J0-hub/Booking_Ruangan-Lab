pipeline {
    agent { label 'windows-release' }

    parameters {
        string(name: 'DOCKER_REPOSITORY', defaultValue: '', trim: true, description: 'Namespace Docker Hub yang diotorisasi untuk image reservasi.')
    }

    options {
        skipDefaultCheckout()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '10'))
        timeout(time: 60, unit: 'MINUTES')
        timestamps()
    }

    stages {
        stage('Checkout main') {
            steps {
                checkout scm
                script {
                    def head = bat(returnStdout: true, script: '@echo off\ngit rev-parse HEAD').trim()
                    def main = bat(returnStdout: true, script: '@echo off\ngit rev-parse refs/remotes/origin/main').trim()
                    if (!(head ==~ /[a-f0-9]{40}/) || head != main || env.CHANGE_ID) {
                        error('Publikasi image hanya menerima HEAD dari origin/main.')
                    }
                    if (!(params.DOCKER_REPOSITORY ==~ /[a-z0-9]+(?:[._-][a-z0-9]+)*/)) {
                        error('Isi namespace Docker Hub yang valid.')
                    }
                    env.CI_IMAGE_TAG = "ci-${java.util.UUID.randomUUID()}"
                    env.PUBLISH_COMMIT = head
                    env.PUBLISH_NAMESPACE = params.DOCKER_REPOSITORY
                }
                script {
                    ['secrets', 'audit', 'sast', 'infra', 'image'].each { category ->
                        dir("reports/${category}") { deleteDir() }
                    }
                }
            }
        }

        stage('Dependency dan gate source') {
            steps {
                bat 'npm.cmd ci --no-audit --no-fund'
                bat 'npm.cmd --prefix apps/frontend ci --no-audit --no-fund'
                bat 'npm.cmd --prefix apps/backend ci --no-audit --no-fund'
                bat 'npm.cmd run ci:secrets:setup'
                bat 'npm.cmd run ci:secrets'
                bat 'npm.cmd run ci:sast:setup'
                bat 'npm.cmd run ci:sast'
                bat 'npm.cmd run ci:audit'
                bat 'npm.cmd run test:ci'
                bat 'npm.cmd run test:app'
                bat 'npm.cmd run test:backend'
                bat 'npm.cmd run typecheck'
                bat 'npm.cmd run ci:infra:setup'
            }
        }

        stage('Build dan scan image') {
            steps {
                withCredentials([
                    string(credentialsId: 'release-prod-supabase-url', variable: 'VITE_SUPABASE_URL'),
                    string(credentialsId: 'release-prod-supabase-public-key', variable: 'VITE_SUPABASE_ANON_KEY')
                ]) {
                    bat 'npm.cmd run docker:scan'
                }
            }
        }

        stage('Push image yang lolos') {
            steps {
                withDockerRegistry([url: 'https://index.docker.io/v1/', credentialsId: 'docker-hub-credentials']) {
                    powershell '''
$ErrorActionPreference = 'Stop'
$images = @{}
foreach ($role in @('frontend', 'backend')) {
    $file = if ($role -eq 'frontend') { 'identity.json' } else { 'backend-identity.json' }
    $evidence = Get-Content -Raw -LiteralPath "reports/image/$file" | ConvertFrom-Json
    $summary = Get-Content -Raw -LiteralPath "reports/image/$role-summary.json" | ConvertFrom-Json
    if ($evidence.imageScanExitCode -ne 0 -or $summary.exitCode -ne 0 -or $summary.status -ne 'passed' -or
        $evidence.imageId -cnotmatch '^sha256:[a-f0-9]{64}$' -or $evidence.image -cne "reservasi-${role}:$env:CI_IMAGE_TAG") {
        throw 'Bukti scan image tidak valid.'
    }
    $images[$role] = $evidence.imageId
}
foreach ($role in @('frontend', 'backend')) {
    $target = "docker.io/$env:PUBLISH_NAMESPACE/reservasi-${role}:$env:PUBLISH_COMMIT-$env:BUILD_NUMBER"
    docker image tag $images[$role] $target
    if ($LASTEXITCODE -ne 0) { throw 'Tag image gagal.' }
    $taggedId = docker image inspect $target --format '{{.Id}}'
    if ($LASTEXITCODE -ne 0 -or $taggedId -cne $images[$role]) { throw 'Identitas image push berbeda dari scan.' }
    docker push $target
    if ($LASTEXITCODE -ne 0) { throw 'Push image gagal.' }
}
'''
                }
            }
        }
    }

    post {
        always {
            archiveArtifacts artifacts: 'reports/secrets/summary.*,reports/audit/summary.*,reports/sast/summary.*,reports/infra/summary.json,reports/image/*summary.json,reports/image/*identity.json', allowEmptyArchive: true, fingerprint: true
        }
    }
}
