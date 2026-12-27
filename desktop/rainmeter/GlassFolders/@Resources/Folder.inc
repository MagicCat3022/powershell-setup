; Shared by every glass folder. Each folder's Folder.ini sets FolderTitle, FolderPath and TileX.
; Colours, stroke, radius and blur come from the BigSur skin, so its Style page also restyles the folders.
[Variables]
@include=#SKINSPATH#BigSur\@Resources\Global.inc
PanelX=11
PanelW=342
; First visible row of icons.
Row=0
OpenAction=[!CommandMeasure Dir Update][!UpdateMeasure Dir][!HideMeterGroup Closed][!ShowMeterGroup Opened][!SetOption BlurTile Disabled 1][!SetOption BlurPanel Disabled #BlurDisabled#][!UpdateMeasure BlurTile][!UpdateMeasure BlurPanel][!UpdateMeterGroup Opened][!ZPos 0][!Redraw]
CloseAction=[!HideMeterGroup Opened][!ShowMeterGroup Closed][!SetOption BlurPanel Disabled 1][!SetOption BlurTile Disabled #BlurDisabled#][!UpdateMeasure BlurTile][!UpdateMeasure BlurPanel][!SetVariable Row 0][!UpdateMeasureGroup Files][!UpdateMeterGroup Closed][!ZPos -2][!Redraw]

[Dir]
Measure=FileView
Path=#FolderPath#
Count=60
ShowDotDot=0
ShowHidden=0
HideExtensions=1
FinishAction=[!UpdateMeasureGroup Files][!UpdateMeasure BlurPanel][!UpdateMeter *][!Redraw]

[FileTotal]
Measure=FileView
Path=[Dir]
Type=FileCount
Group=Files

[FolderTotal]
Measure=FileView
Path=[Dir]
Type=FolderCount
Group=Files

[PanelH]
Measure=Calc
Formula=56+104*Clamp(Ceil((FileTotal+FolderTotal)/3),1,4)
Group=Files
DynamicVariables=1

[Total]
Measure=Calc
Formula=FileTotal+FolderTotal
Group=Files
IfCondition=Total > 60
IfTrueAction=[!SetOption PanelTitle Text "#FolderTitle# (60 of [Total:0] shown)"]
IfFalseAction=[!SetOption PanelTitle Text "#FolderTitle#"]

[TotalRows]
Measure=Calc
Formula=Clamp(Ceil(Total/3),1,20)
Group=Files

[RowUp]
Measure=Calc
Formula=Max(#Row#-1,0)
Group=Files
DynamicVariables=1

[RowDown]
Measure=Calc
Formula=Min(#Row#+1,Max(TotalRows-4,0))
Group=Files
DynamicVariables=1

[BlurTile]
Measure=Plugin
Plugin=GlassBlur
Type=Blur
BlurRegion=2,#TileX#,11,96,96,#radius#
Disabled=#BlurDisabled#

[BlurPanel]
Measure=Plugin
Plugin=GlassBlur
Type=Blur
BlurRegion=2,#PanelX#,11,#PanelW#,[PanelH],30
Disabled=1
DynamicVariables=1

[Icon1]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(1+3*#Row#)
DynamicVariables=1
Group=Files

[Name1]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(1+3*#Row#)
DynamicVariables=1
Group=Files

[Icon2]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(2+3*#Row#)
DynamicVariables=1
Group=Files

[Name2]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(2+3*#Row#)
DynamicVariables=1
Group=Files

[Icon3]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(3+3*#Row#)
DynamicVariables=1
Group=Files

[Name3]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(3+3*#Row#)
DynamicVariables=1
Group=Files

[Icon4]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(4+3*#Row#)
DynamicVariables=1
Group=Files

[Name4]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(4+3*#Row#)
DynamicVariables=1
Group=Files

[Icon5]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(5+3*#Row#)
DynamicVariables=1
Group=Files

[Name5]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(5+3*#Row#)
DynamicVariables=1
Group=Files

[Icon6]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(6+3*#Row#)
DynamicVariables=1
Group=Files

[Name6]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(6+3*#Row#)
DynamicVariables=1
Group=Files

[Icon7]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(7+3*#Row#)
DynamicVariables=1
Group=Files

[Name7]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(7+3*#Row#)
DynamicVariables=1
Group=Files

[Icon8]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(8+3*#Row#)
DynamicVariables=1
Group=Files

[Name8]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(8+3*#Row#)
DynamicVariables=1
Group=Files

[Icon9]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(9+3*#Row#)
DynamicVariables=1
Group=Files

[Name9]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(9+3*#Row#)
DynamicVariables=1
Group=Files

[Icon10]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(10+3*#Row#)
DynamicVariables=1
Group=Files

[Name10]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(10+3*#Row#)
DynamicVariables=1
Group=Files

[Icon11]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(11+3*#Row#)
DynamicVariables=1
Group=Files

[Name11]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(11+3*#Row#)
DynamicVariables=1
Group=Files

[Icon12]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=(12+3*#Row#)
DynamicVariables=1
Group=Files

[Name12]
Measure=FileView
Path=[Dir]
Type=FileName
Index=(12+3*#Row#)
DynamicVariables=1
Group=Files

; Rainmeter only finds an icon for an item that an icon measure points at. These cover the rows below the visible 12.
[More13]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=13
Group=Files

[More14]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=14
Group=Files

[More15]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=15
Group=Files

[More16]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=16
Group=Files

[More17]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=17
Group=Files

[More18]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=18
Group=Files

[More19]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=19
Group=Files

[More20]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=20
Group=Files

[More21]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=21
Group=Files

[More22]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=22
Group=Files

[More23]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=23
Group=Files

[More24]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=24
Group=Files

[More25]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=25
Group=Files

[More26]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=26
Group=Files

[More27]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=27
Group=Files

[More28]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=28
Group=Files

[More29]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=29
Group=Files

[More30]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=30
Group=Files

[More31]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=31
Group=Files

[More32]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=32
Group=Files

[More33]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=33
Group=Files

[More34]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=34
Group=Files

[More35]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=35
Group=Files

[More36]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=36
Group=Files

[More37]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=37
Group=Files

[More38]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=38
Group=Files

[More39]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=39
Group=Files

[More40]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=40
Group=Files

[More41]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=41
Group=Files

[More42]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=42
Group=Files

[More43]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=43
Group=Files

[More44]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=44
Group=Files

[More45]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=45
Group=Files

[More46]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=46
Group=Files

[More47]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=47
Group=Files

[More48]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=48
Group=Files

[More49]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=49
Group=Files

[More50]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=50
Group=Files

[More51]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=51
Group=Files

[More52]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=52
Group=Files

[More53]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=53
Group=Files

[More54]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=54
Group=Files

[More55]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=55
Group=Files

[More56]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=56
Group=Files

[More57]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=57
Group=Files

[More58]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=58
Group=Files

[More59]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=59
Group=Files

[More60]
Measure=FileView
Path=[Dir]
Type=Icon
IconSize=Large
Index=60
Group=Files

[Bounds]
Meter=Image
X=0
Y=0
W=364
H=494

[Tile]
Meter=Shape
Group=Closed
Shape=Rectangle #TileX#,11,96,96,#radius# | StrokeWidth #StrokeWidth# | Stroke LinearGradient StrokeGradient | Fill LinearGradient FillGradient
FillGradient=#colorskinGradAngle# | #colorskin#,#opacity2# ; 0.0 | #colorskinGrad#,#opacity2# ; 1.0
StrokeGradient=#StrokeAngle# | #StrokeColor# ; 0.0 | #StrokeColorGrad# ; 0.5 | #StrokeColor# ; 1.0
MouseActionCursor=1
ToolTipText=
LeftMouseUpAction=#OpenAction#
MouseOverAction=[!CommandMeasure Dir Update][!UpdateMeasure Dir]

[Mini1]
Meter=Image
Group=Closed
MeasureName=Icon1
X=(#TileX#+11)
Y=22
W=22
H=22
PreserveAspectRatio=1

[Mini2]
Meter=Image
Group=Closed
MeasureName=Icon2
X=(#TileX#+37)
Y=22
W=22
H=22
PreserveAspectRatio=1

[Mini3]
Meter=Image
Group=Closed
MeasureName=Icon3
X=(#TileX#+63)
Y=22
W=22
H=22
PreserveAspectRatio=1

[Mini4]
Meter=Image
Group=Closed
MeasureName=Icon4
X=(#TileX#+11)
Y=48
W=22
H=22
PreserveAspectRatio=1

[Mini5]
Meter=Image
Group=Closed
MeasureName=Icon5
X=(#TileX#+37)
Y=48
W=22
H=22
PreserveAspectRatio=1

[Mini6]
Meter=Image
Group=Closed
MeasureName=Icon6
X=(#TileX#+63)
Y=48
W=22
H=22
PreserveAspectRatio=1

[Mini7]
Meter=Image
Group=Closed
MeasureName=Icon7
X=(#TileX#+11)
Y=74
W=22
H=22
PreserveAspectRatio=1

[Mini8]
Meter=Image
Group=Closed
MeasureName=Icon8
X=(#TileX#+37)
Y=74
W=22
H=22
PreserveAspectRatio=1

[Mini9]
Meter=Image
Group=Closed
MeasureName=Icon9
X=(#TileX#+63)
Y=74
W=22
H=22
PreserveAspectRatio=1

[Label]
Meter=String
Group=Closed
Text=#FolderTitle#
X=(#TileX#+48)
Y=112
StringAlign=Center
FontFace=#ThemeFont#
FontSize=10
FontColor=255,255,255
StringEffect=Shadow
FontEffectColor=0,0,0,200
AntiAlias=1

[Panel]
Meter=Shape
Group=Opened
Hidden=1
DynamicVariables=1
Shape=Rectangle #PanelX#,11,#PanelW#,[PanelH],30 | StrokeWidth #StrokeWidth# | Stroke LinearGradient StrokeGradient | Fill LinearGradient FillGradient
FillGradient=#colorskinGradAngle# | #colorskin#,(150+97*#BlurDisabled#) ; 0.0 | #colorskinGrad#,(150+97*#BlurDisabled#) ; 1.0
StrokeGradient=#StrokeAngle# | #StrokeColor# ; 0.0 | #StrokeColorGrad# ; 0.5 | #StrokeColor# ; 1.0
LeftMouseUpAction=[]
MouseScrollUpAction=[!SetVariable Row [RowUp:0]][!UpdateMeasureGroup Files][!UpdateMeterGroup Opened][!Redraw]
MouseScrollDownAction=[!SetVariable Row [RowDown:0]][!UpdateMeasureGroup Files][!UpdateMeterGroup Opened][!Redraw]

[Thumb]
Meter=Shape
Group=Opened
Hidden=1
DynamicVariables=1
Shape=Rectangle (#PanelX#+#PanelW#-7),(60+400*#Row#/[TotalRows]),(3*([TotalRows]>4)),(1600/[TotalRows]),1.5 | StrokeWidth 0 | Fill Color 255,255,255,110

[PanelTitle]
Meter=String
MouseActionCursor=1
ToolTipText=Open this folder in File Explorer
LeftMouseUpAction=["#FolderPath#"]#CloseAction#
Group=Opened
Hidden=1
Text=#FolderTitle#
X=(#PanelX#+#PanelW#/2)
Y=26
StringAlign=Center
FontFace=#ThemeFont#
FontSize=12
FontWeight=700
FontColor=255,255,255
AntiAlias=1

[Cell1]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+16),56,(102*([Total]>=1+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell1 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell1][!Redraw]
MouseLeaveAction=[!SetOption Cell1 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell1][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon1 FollowPath]#CloseAction#

[Big1]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon1
X=(#PanelX#+43)
Y=64
W=48
H=48
PreserveAspectRatio=1

[Text1]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name1
X=(#PanelX#+67)
Y=118
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell2]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+120),56,(102*([Total]>=2+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell2 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell2][!Redraw]
MouseLeaveAction=[!SetOption Cell2 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell2][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon2 FollowPath]#CloseAction#

[Big2]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon2
X=(#PanelX#+147)
Y=64
W=48
H=48
PreserveAspectRatio=1

[Text2]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name2
X=(#PanelX#+171)
Y=118
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell3]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+224),56,(102*([Total]>=3+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell3 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell3][!Redraw]
MouseLeaveAction=[!SetOption Cell3 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell3][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon3 FollowPath]#CloseAction#

[Big3]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon3
X=(#PanelX#+251)
Y=64
W=48
H=48
PreserveAspectRatio=1

[Text3]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name3
X=(#PanelX#+275)
Y=118
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell4]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+16),160,(102*([Total]>=4+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell4 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell4][!Redraw]
MouseLeaveAction=[!SetOption Cell4 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell4][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon4 FollowPath]#CloseAction#

[Big4]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon4
X=(#PanelX#+43)
Y=168
W=48
H=48
PreserveAspectRatio=1

[Text4]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name4
X=(#PanelX#+67)
Y=222
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell5]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+120),160,(102*([Total]>=5+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell5 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell5][!Redraw]
MouseLeaveAction=[!SetOption Cell5 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell5][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon5 FollowPath]#CloseAction#

[Big5]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon5
X=(#PanelX#+147)
Y=168
W=48
H=48
PreserveAspectRatio=1

[Text5]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name5
X=(#PanelX#+171)
Y=222
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell6]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+224),160,(102*([Total]>=6+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell6 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell6][!Redraw]
MouseLeaveAction=[!SetOption Cell6 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell6][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon6 FollowPath]#CloseAction#

[Big6]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon6
X=(#PanelX#+251)
Y=168
W=48
H=48
PreserveAspectRatio=1

[Text6]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name6
X=(#PanelX#+275)
Y=222
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell7]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+16),264,(102*([Total]>=7+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell7 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell7][!Redraw]
MouseLeaveAction=[!SetOption Cell7 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell7][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon7 FollowPath]#CloseAction#

[Big7]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon7
X=(#PanelX#+43)
Y=272
W=48
H=48
PreserveAspectRatio=1

[Text7]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name7
X=(#PanelX#+67)
Y=326
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell8]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+120),264,(102*([Total]>=8+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell8 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell8][!Redraw]
MouseLeaveAction=[!SetOption Cell8 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell8][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon8 FollowPath]#CloseAction#

[Big8]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon8
X=(#PanelX#+147)
Y=272
W=48
H=48
PreserveAspectRatio=1

[Text8]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name8
X=(#PanelX#+171)
Y=326
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell9]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+224),264,(102*([Total]>=9+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell9 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell9][!Redraw]
MouseLeaveAction=[!SetOption Cell9 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell9][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon9 FollowPath]#CloseAction#

[Big9]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon9
X=(#PanelX#+251)
Y=272
W=48
H=48
PreserveAspectRatio=1

[Text9]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name9
X=(#PanelX#+275)
Y=326
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell10]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+16),368,(102*([Total]>=10+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell10 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell10][!Redraw]
MouseLeaveAction=[!SetOption Cell10 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell10][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon10 FollowPath]#CloseAction#

[Big10]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon10
X=(#PanelX#+43)
Y=376
W=48
H=48
PreserveAspectRatio=1

[Text10]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name10
X=(#PanelX#+67)
Y=430
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell11]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+120),368,(102*([Total]>=11+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell11 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell11][!Redraw]
MouseLeaveAction=[!SetOption Cell11 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell11][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon11 FollowPath]#CloseAction#

[Big11]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon11
X=(#PanelX#+147)
Y=376
W=48
H=48
PreserveAspectRatio=1

[Text11]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name11
X=(#PanelX#+171)
Y=430
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1

[Cell12]
Meter=Shape
DynamicVariables=1
Group=Opened
Hidden=1
Shape=Rectangle (#PanelX#+224),368,(102*([Total]>=12+3*#Row#)),100,14 | StrokeWidth 0 | Extend Fill
Fill=Fill Color 255,255,255,1
MouseActionCursor=1
MouseOverAction=[!SetOption Cell12 Fill "Fill Color 255,255,255,36"][!UpdateMeter Cell12][!Redraw]
MouseLeaveAction=[!SetOption Cell12 Fill "Fill Color 255,255,255,1"][!UpdateMeter Cell12][!Redraw]
LeftMouseUpAction=[!CommandMeasure Icon12 FollowPath]#CloseAction#

[Big12]
Meter=Image
Group=Opened
Hidden=1
MeasureName=Icon12
X=(#PanelX#+251)
Y=376
W=48
H=48
PreserveAspectRatio=1

[Text12]
Meter=String
Group=Opened
Hidden=1
MeasureName=Name12
X=(#PanelX#+275)
Y=430
W=96
H=32
StringAlign=Center
ClipString=1
FontFace=#ThemeFont#
FontSize=9
FontColor=255,255,255
AntiAlias=1
