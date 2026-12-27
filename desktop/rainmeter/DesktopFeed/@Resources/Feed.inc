[Variables]
; Colours, stroke, radius and font come from the BigSur skin, so its Style page also restyles these.
@include=#SKINSPATH#BigSur\@Resources\Global.inc
Data=%LOCALAPPDATA%\DesktopFeed
Python={{PYTHONW}}

[Tile]
Meter=Shape
X=0
Y=0
FillGradient=#colorskinGradAngle# | #colorskin#,#TileAlpha# ; 0.0 | #colorskinGrad#,#TileAlpha# ; 1.0
StrokeGradient=#StrokeAngle# | #StrokeColor# ; 0.0 | #StrokeColorGrad# ; 0.5 | #StrokeColor# ; 1.0
LeftMouseUpAction=[]

[Text]
FontFace=#ThemeFont#
FontColor=#textcolor2#,235
AntiAlias=1
ClipString=1

[Quiet]
FontColor=#textcolor2#,165

[CellStyle]
Colour=Fill Color 255,255,255,1
MouseActionCursor=1
