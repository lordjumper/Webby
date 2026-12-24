Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\src\Webby\app.ico'
$pngs = foreach ($s in 16,24,32,48,64,256) {
  $b = New-Object Drawing.Bitmap $s,$s; $g = [Drawing.Graphics]::FromImage($b); $g.SmoothingMode='AntiAlias'; $g.ScaleTransform($s/64,$s/64)
  $p = New-Object Drawing.Drawing2D.GraphicsPath
  $p.AddArc(0,0,30,30,180,90); $p.AddArc(34,0,30,30,270,90); $p.AddArc(34,34,30,30,0,90); $p.AddArc(0,34,30,30,90,90); $p.CloseFigure()
  $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(24,25,26))),$p)
  $pen = New-Object Drawing.Pen ([Drawing.Color]::White),7; $pen.StartCap='Round'; $pen.EndCap='Round'; $pen.LineJoin='Round'
  $pts = [Drawing.PointF[]]@((New-Object Drawing.PointF 14,20),(New-Object Drawing.PointF 23,44),(New-Object Drawing.PointF 32,24),(New-Object Drawing.PointF 41,44),(New-Object Drawing.PointF 50,20))
  $g.DrawLines($pen,$pts); $g.Dispose()
  $ms = New-Object IO.MemoryStream; $b.Save($ms,'Png'); ,@($s,$ms.ToArray())
}
$fs=[IO.File]::Create($out); $w=New-Object IO.BinaryWriter $fs
$w.Write([uint16]0);$w.Write([uint16]1);$w.Write([uint16]$pngs.Count); $o=6+16*$pngs.Count
foreach($p in $pngs){ $d=[byte]($p[0] % 256); $w.Write($d);$w.Write($d);$w.Write([uint16]0);$w.Write([uint16]1);$w.Write([uint16]32);$w.Write([uint32]$p[1].Length);$w.Write([uint32]$o);$o+=$p[1].Length }
foreach($p in $pngs){ $w.Write([byte[]]$p[1]) }; $w.Close()
