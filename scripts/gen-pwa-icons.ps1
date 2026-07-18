Add-Type -AssemblyName System.Drawing
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -ErrorAction SilentlyContinue
# scripts/ 기준 상위가 프로젝트 루트
$project = Resolve-Path (Join-Path $PSScriptRoot '..')
$outDir = Join-Path $project 'public\icons'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$sizes = @(192, 512)
foreach ($s in $sizes) {
  $bmp = New-Object System.Drawing.Bitmap $s, $s
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear([System.Drawing.Color]::FromArgb(255, 251, 245, 238))
  $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 224, 112, 74))
  $fontSize = [math]::Floor($s * 0.48)
  $font = New-Object System.Drawing.Font(
    'Malgun Gothic',
    [float]$fontSize,
    [System.Drawing.FontStyle]::Bold,
    [System.Drawing.GraphicsUnit]::Pixel
  )
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = 'Center'
  $sf.LineAlignment = 'Center'
  $rect = New-Object System.Drawing.RectangleF(0, 0, $s, $s)
  $g.DrawString([char]0xD478, $font, $brush, $rect, $sf)  # '푸'
  $path = Join-Path $outDir ("icon-{0}.png" -f $s)
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  $font.Dispose()
  $brush.Dispose()
  Write-Output "wrote $path"
}
