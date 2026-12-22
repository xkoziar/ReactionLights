import { Fragment, useMemo, useState, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { modes, type Mode } from './modes';
import { reactionSeries, type Session } from './stats';
import { original, translate } from './language';

const ink = '#192438', teal = '#126B60';
const top = 14, height = 108;

export function ReactionChart({ history, en, open }: {
  history: Session[]; en: boolean; open: (index:number)=>void;
}) {
  const plot = useRef<ScrollView>(null);
  const games = useMemo(()=>Array.from(new Set(history.map(h=>h.mode))),[history]);
  const [selected,select] = useState<Mode>();
  const mode = selected && games.includes(selected) ? selected : games[0];
  const series = useMemo(()=>reactionSeries(history,mode),[history,mode]);
  const [width,setWidth] = useState(0);
  const t = en ? translate : original;
  const first = series[0], last = series.at(-1);
  const delta = first && last ? last.ms-first.ms : 0;
  const min = series.reduce((v,p)=>Math.min(v,p.ms),Infinity);
  const max = series.reduce((v,p)=>Math.max(v,p.ms),0);
  const low = first ? Math.max(0,Math.floor(min/50)*50) : 0;
  const step = Math.max(50,Math.ceil((max-low)/100)*50);
  const gap = Math.max(46,(width-46)/Math.max(1,series.length-1));
  const y = (ms:number)=>top+height*(1-(ms-low)/(2*step));
  const date = (stamp:number)=>new Date(stamp).toLocaleDateString(en?'en-GB':'cs-CZ',{day:'numeric',month:'numeric'});
  const change = !delta ? (en?'No change':'Beze změny') : Math.abs(delta)+' ms '+
    (delta<0 ? (en?'faster':'rychleji') : (en?'slower':'pomaleji'));

  return <View style={{gap:10}}>
    <Text accessibilityRole="header" style={s.title}>{en?'Reaction time':'Reakční čas'}</Text>
    {games.length>1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={{gap:8}}>
      {games.map(k=><Pressable key={k} accessibilityRole="radio" accessibilityState={{checked:k===mode}}
        onPress={()=>select(k)} style={[s.choice,{backgroundColor:mode===k?modes[k][2]:'#EFF3F6'}]}>
        <Text style={s.label}>{t(modes[k][0])}</Text>
      </Pressable>)}
    </ScrollView> : mode && <Text style={s.label}>{t(modes[mode][0])}</Text>}
    {!last ? <Text style={s.note}>{en?'Your first recorded hit will appear here.':'Graf se zobrazí po prvním zaznamenaném zásahu.'}</Text> : <>
      <View style={{flexDirection:'row',alignItems:'baseline',flexWrap:'wrap',gap:10}}>
        <Text style={s.value}>{last.ms} ms</Text>
        <Text style={s.note}>{en?'Latest average':'Poslední průměr'}</Text>
      </View>
      {series.length>1 && <>
        <View style={{flexDirection:'row'}}>
          <View style={{width:50}}>
            {[2,1,0].map(n=><Text key={n} numberOfLines={1} adjustsFontSizeToFit
              style={[s.tick,{position:'absolute',right:6,top:top+height*(1-n/2)-9}]}>{low+n*step}</Text>)}
          </View>
          <View style={{flex:1}} onLayout={e=>setWidth(Math.floor(e.nativeEvent.layout.width))}>
            {[0,1,2].map(n=><View key={n} style={[s.rule,{top:top+n*height/2}]}/>)}
            {width>0 && <ScrollView horizontal key={mode+width} showsHorizontalScrollIndicator={false}
              contentOffset={{x:Math.max(0,gap*(series.length-1)+46-width),y:0}}
              ref={plot} onContentSizeChange={()=>plot.current?.scrollToEnd({animated:false})}>
              <View style={{width:gap*(series.length-1)+46,height:height+58}}>
                {series.map((point,i)=>{
                  const prev=series[i-1], x=23+i*gap, cy=y(point.ms);
                  const dy=prev?cy-y(prev.ms):0;
                  const length=Math.hypot(gap,dy);
                  return <Fragment key={point.index}>
                    {!!prev && <View pointerEvents="none" style={{position:'absolute',height:2.5,width:length,
                      left:x-(gap+length)/2,top:cy-dy/2-1.25,backgroundColor:teal,
                      transform:[{rotate:Math.atan2(dy,gap)+'rad'}]}}/>}
                    <Pressable accessibilityRole="button"
                      accessibilityLabel={date(point.date)+', '+point.ms+' ms'}
                      onPress={()=>open(point.index)} style={{position:'absolute',left:x-23,width:46,top:0,bottom:0,alignItems:'center'}}>
                      <View style={[s.dot,{top:cy-5,backgroundColor:point===last?teal:'#FCFCFA'}]}/>
                      {(i===0 || point===last || (i%2===0 && i<series.length-2)) &&
                        <Text numberOfLines={1} adjustsFontSizeToFit style={[s.tick,{position:'absolute',bottom:6}]}>{date(point.date)}</Text>}
                    </Pressable>
                  </Fragment>;
                })}
              </View>
            </ScrollView>}
          </View>
        </View>
        <Text style={s.label}>{change}{en?' since the first session':' oproti prvnímu měření'}</Text>
      </>}
      <Text style={s.note}>{series.length===1
        ? (en?'Play again to see your progress.':'Po další hře uvidíš vývoj času.')
        : (en?'Average per session. Tap a point for details.':'Průměr za hru. Klepnutím na bod otevřeš detail.')}</Text>
    </>}
  </View>;
}

const s=StyleSheet.create({
  title:{fontSize:19,fontWeight:'700',color:ink},
  label:{fontSize:15,fontWeight:'600',color:ink},
  choice:{minHeight:46,justifyContent:'center',borderRadius:15,paddingHorizontal:14},
  value:{fontSize:26,fontWeight:'800',color:teal},
  note:{color:'#536072',fontSize:14,lineHeight:20},
  tick:{color:'#536072',fontSize:12,lineHeight:18},
  rule:{position:'absolute',height:1,left:0,right:0,backgroundColor:'#DFE6E7'},
  dot:{width:10,height:10,borderRadius:5,borderColor:teal,borderWidth:2},
});


