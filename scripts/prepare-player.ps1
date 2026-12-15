# Windows x64. Fetches the runtimes the installer includes: libmpv for playback and FFmpeg to
# send the screen to a TV (ADR-0011). Both builds are pinned and checked with SHA-256.
param([switch]$WithFixture)
$ErrorActionPreference = 'Stop'
$tar = "$env:SystemRoot\System32\tar.exe"
$root = Join-Path $PSScriptRoot '..\vendor\mpv'
New-Item -ItemType Directory -Force -Path $root | Out-Null
$archive = Join-Path $root 'mpv.7z'
$hash = '9f7cb0c52e4e1297aa5ab2e33fe59273b81646a8d93b9361042d8d4c875d3af5'
if (!(Test-Path $archive)) {
    Invoke-WebRequest 'https://github.com/shinchiro/mpv-winbuild-cmake/releases/download/20261210/mpv-dev-x86_64-20261210-git-afd386480c.7z' -OutFile $archive
}
if ((Get-FileHash $archive).Hash -ne $hash) { throw 'Unexpected mpv archive checksum' }
& $tar -xf $archive -C $root libmpv-2.dll
if ($LASTEXITCODE) { throw 'Cannot extract libmpv-2.dll' }

# FFmpeg 9.1, essentials build by gyan.dev (GPL): ddagrab, NVENC, CUDA, x264, GDI and DirectShow.
$ffmpegVersion = '9.1'
$ffmpegHash = 'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd'
$ffmpegRoot = Join-Path $PSScriptRoot '..\vendor\ffmpeg'
New-Item -ItemType Directory -Force -Path $ffmpegRoot | Out-Null
$package = Join-Path $ffmpegRoot "ffmpeg-$ffmpegVersion.zip"
if (!(Test-Path $package)) {
    Invoke-WebRequest "https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-$ffmpegVersion-essentials_build.zip" -OutFile $package
}
if ((Get-FileHash $package -Algorithm SHA256).Hash -ne $ffmpegHash) {
    Remove-Item $package
    throw 'Unexpected FFmpeg archive checksum'
}
$folder = "ffmpeg-$ffmpegVersion-essentials_build"
& $tar -xf $package -C $ffmpegRoot --strip-components 1 "$folder/bin/ffmpeg.exe" "$folder/LICENSE"
if ($LASTEXITCODE) { throw 'Cannot extract ffmpeg.exe' }
$ffmpeg = Join-Path $ffmpegRoot 'bin\ffmpeg.exe'

if (!$WithFixture) { return }
# Flash and beep together every second for a visible sync reference.
& $ffmpeg -v error -y -f lavfi -i 'testsrc2=size=1280x720:rate=30' -f lavfi -i 'sine=frequency=600:sample_rate=48000' -vf "drawbox=x=30:y=30:w=150:h=150:color=white:t=fill:enable='lt(mod(t,1),0.12)'" -af "volume='if(lt(mod(t,1),0.12),0.35,0)':eval=frame" -t 30 -c:v libx264 -preset veryfast -g 30 -sc_threshold 0 -c:a aac (Join-Path $root 'clip.mp4')
if ($LASTEXITCODE) { throw 'Cannot create test clip' }
# Three minutes, two labelled audio tracks and subtitles for the player menus.
$subtitles = Join-Path $root 'subtitles.srt'
$lines = 0..88 | ForEach-Object {
    $from = [TimeSpan]::FromSeconds(2 * $_).ToString('hh\:mm\:ss'); $to = [TimeSpan]::FromSeconds(2 * $_ + 1).ToString('hh\:mm\:ss')
    "$($_ + 1)`n$from,000 --> $to,900`nTexto de prueba $($_ + 1)`n"
}
[IO.File]::WriteAllText($subtitles, $lines -join "`n")
& $ffmpeg -v error -y -f lavfi -i 'gradients=size=1920x1080:rate=24:speed=0.02:duration=180' -f lavfi -i 'sine=frequency=330:sample_rate=48000' -f lavfi -i 'sine=frequency=520:sample_rate=48000' -i $subtitles -map 0:v -map 1:a -map 2:a -map 3:s -t 180 -metadata:s:a:0 language=spa -metadata:s:a:1 language=eng -metadata:s:a:1 'title=Comentarios' -metadata:s:s:0 language=spa -disposition:s:0 0 -filter:a 'volume=0.1' -pix_fmt yuv420p -c:v libx264 -preset veryfast -crf 30 -g 48 -c:a aac -c:s srt (Join-Path $root 'tracks.mkv')
if ($LASTEXITCODE) { throw 'Cannot create the track fixture' }
