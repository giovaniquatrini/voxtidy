# Works out the next version from the commits since the last tag (Conventional Commits).
# Prints nothing when there is nothing to release.
$ErrorActionPreference = 'Stop'
$last = git tag --list 'v*' --sort=-v:refname | Select-Object -First 1
if (-not $last) { return '0.1.0' }

$range = "$last..HEAD"
$subjects = @(git log $range --format=%s)
$bodies = (git log $range --format=%b) -join "`n"
$major, $minor, $patch = $last.TrimStart('v').Split('.') | ForEach-Object { [int]$_ }

if ($subjects -match '^\w+(\([^)]*\))?!:' -or $bodies -cmatch '(?m)^BREAKING CHANGE:') { "$($major + 1).0.0" }
elseif ($subjects -match '^feat(\([^)]*\))?:') { "$major.$($minor + 1).0" }
elseif ($subjects -match '^(fix|perf)(\([^)]*\))?:') { "$major.$minor.$($patch + 1)" }
