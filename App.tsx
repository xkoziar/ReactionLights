import { ReactionChart } from './src/ReactionChart';
import { original, translate } from './src/language';
import { loadLibrary, saveLibrary } from './src/storage';
import { addProfile, removeProfile, combine, empty, record, summarize, type Library, type Stats } from './src/stats';
import { modes, type Mode } from './src/modes';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, AppState, TextInput, DrawerLayoutAndroid, Modal, Platform, useWindowDimensions, Image, Pressable, ScrollView, StatusBar, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, SENSORS, type Color, type Sensor, type Settings } from './src/protocol';
import { defaults, initialSnapshot, Trainer } from './src/trainer';

const colors = Object.keys(COLORS) as Color[];
const sensors = Object.keys(SENSORS) as Sensor[];
const displaySeconds = (value: number | undefined, en:boolean) => value === undefined ? '—' : `${(value / 1000).toFixed(2).replace('.', en?'.':',')} s`;

function Button({ label, onPress, disabled, primary = false }: {
  label: string; onPress: () => void; disabled?: boolean; primary?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, {paddingHorizontal:14}, primary && styles.primary, (disabled || pressed) && styles.dim]}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </Pressable>
  );
}

function TrainingKeepAwake() {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  return null;
}

function TrainingScreen() {
  const [timing,setTiming] = useState(defaults);
  const [sheet,setSheet] = useState<'games'|'timing'|'settings'|'battle'|'lights'|'language'|'history'|'assign'|'new'|'report'>();
  const drawer = useRef<DrawerLayoutAndroid>(null);
  const width = Math.min(340, useWindowDimensions().width * 0.86);
  const [players, setPlayers] = useState(2);
  const [duration, setDuration] = useState(30);
  const [mode, setMode] = useState<Mode>('standard');
  const [results, setResults] = useState(initialSnapshot);
  const [settings, setSettings] = useState<Settings>({ color: 'green', sensor: 'lightTap', beep: false });
  const trainer = useRef<Trainer | null>(null);
  const [library,setLibrary] = useState<Library>();
  const [problem,setProblem] = useState('');
  const en = library?.language!=='cs';
  const t = en ? translate : original;
  const seconds = (value?:number) => displaySeconds(value,en);
  const [renaming,setRenaming] = useState(false);
  const [historyIndex,setHistoryIndex] = useState(0);
  const [limit,setLimit] = useState(10);
  const [selected,setSelected] = useState('');
  const [draft,setDraft] = useState('');
  const [fromAssign,setFromAssign] = useState(false);
  const [assignments,setAssignments] = useState<Partial<Record<Mode,string[]>>>({});
  const seats = Array.from({length:mode==='battle'?players:1},(_,i)=>assignments[mode]?.[i]??'');
  const currentSeats = useRef<string[]>([]);
  const profiles = library?.players??[];
  const profile = profiles.find(p=>p.id===selected);
  const playerName = (id:string) => profiles.find(p=>p.id===id)?.name;
  const [report,setReport] = useState<{result:typeof results; ids:string[]}>();
  const previous = useRef(initialSnapshot.phase);
  const entry = profile?.history?.[historyIndex];
  const dateLabel = (stamp:number)=>new Date(stamp).toLocaleString(en?'en-GB':'cs-CZ',{
    day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'
  });
  useEffect(()=>{
    if (!selected) return;
    const sub = BackHandler.addEventListener('hardwareBackPress',()=>{setSelected('');return true;});
    return ()=>sub.remove();
  },[selected]);
  function deletePlayer() {
    if (!profile || !library) return;
    Alert.alert(t('Smazat hráče'),en?'Delete '+profile.name+' and all their results? This cannot be undone.':
      'Smazat hráče '+profile.name+' včetně všech jeho výsledků? Tuto akci nelze vrátit.',[
      {text:t('Zrušit'),style:'cancel'},
      {text:t('Smazat'),style:'destructive',onPress:()=>{
        const next=removeProfile(library,profile.id);
        try {
          saveLibrary(next);
          setLibrary(next);
          setSelected('');
          setAssignments(Object.fromEntries(Object.entries(assignments).map(([m,list])=>
            [m,list.map(id=>id===profile.id?'':id)])));
          saveLibrary(next);
          setProblem('');
        } catch { setProblem(t('Změny se neuložily. Zkontroluj volné místo.')); }
      }}
    ]);
  }
  function persist(data:Library) {
    setLibrary(data);
    try { saveLibrary(data); setProblem(''); }
    catch { setProblem(t('Změny se neuložily. Zkontroluj volné místo.')); }
  }
  useEffect(()=>{
    try { setLibrary(loadLibrary()); }
    catch { setProblem(t('Profily nelze načíst. Dostupná je rychlá hra.')); }
  },[]);
  useEffect(()=>{
    const finished = previous.current!=='idle' && results.phase==='idle';
    previous.current = results.phase;
    if (!finished || !library) return;
    const ids = currentSeats.current;
    setReport({result:results,ids});
    const updated = record(library,ids,results);
    if (updated!==library) persist(updated);
    if (library.showResults) setSheet('report');
  },[results,library]);
  function addPlayer(assign:boolean) {
    drawer.current?.closeDrawer();
    setRenaming(false);
    setDraft('');
    setFromAssign(assign);
    setSheet('new');
  }
  const normalized = draft.trim().replace(/\s+/g,' ');
  const duplicate = profiles.some(p=>(!renaming||p.id!==selected)&&p.name.toLocaleLowerCase('cs')===normalized.toLocaleLowerCase('cs'));
  function createPlayer() {
    if (!library || !normalized || duplicate) return;
    if (renaming) {
      persist({...library,players:profiles.map(p=>p.id===selected?{...p,name:normalized}:p)});
      setRenaming(false);
      setSheet(undefined);
      return;
    }
    const {player:{id},data}=addProfile(library,normalized);
    persist(data);
    if (fromAssign) {
      const updated = [...seats];
      const firstFree = updated.indexOf('');
      if (firstFree>=0) updated[firstFree]=id;
      setAssignments({...assignments,[mode]:updated});
    }
    if (!fromAssign) {setSelected(id);setLimit(10);}
    setSheet(fromAssign?'assign':undefined);
  }

  useEffect(() => {
    let controller: Trainer;
    try { controller = new Trainer(setResults); }
    catch {
      setResults({ ...initialSnapshot, message: t('Bluetooth modul není dostupný. Použij nativní vývojový build.') });
      return;
    }
    trainer.current = controller;
    if (AppState.currentState) controller.setForeground(AppState.currentState === 'active');
    const appState = AppState.addEventListener('change', state => controller.setForeground(state === 'active'));
    return () => {
      appState.remove();
      trainer.current = null;
      controller.dispose();
    };
  }, []);

  const ready = results.lights.filter(light => light.state === 'ready').length;
  const needed = mode === 'difference' ? 3 : mode === 'battle' ? players : 1;

  const idle = results.phase === 'idle';
  const [rawName, rawDescription, tint] = modes[mode];
  const name=t(rawName), description=t(rawDescription);
  const multi = mode === 'difference' || mode === 'battle';
  const close = () => setSheet(undefined);
  const search = () => void trainer.current?.findLights();
  const start = () => {
    currentSeats.current = seats;
    setReport(undefined);
    trainer.current?.start(settings,mode,players,duration,timing);
  };
  const scores = results.scores;
  const battle = results.battle;
  const avg = scores.length ? scores.reduce((a,b)=>a+b,0)/scores.length : undefined;
  const format = (ms:number) => String(ms/1000).replace('.',en?'.':',');
  const delay = (ms:number) => timing.random ? format(ms/2)+'–'+format(ms*1.5)+' s' : format(ms)+' s';
  const showResults = results.lastMode === mode && (!idle || scores.length + results.misses > 0 || !!battle);
  const menuItems = () => <>
      <Text accessibilityRole="header" style={styles.section}>{t('Hry')}</Text>
      {(Object.keys(modes) as Mode[]).map(key =>
        <Pressable key={key} accessibilityRole="button" accessibilityState={{selected:!profile && key===mode}}
          onPress={() => {setSelected('');setMode(key); drawer.current?.closeDrawer(); close();}}
          style={[styles.item,{backgroundColor:!profile && key===mode?modes[key][2]:'transparent',paddingHorizontal:14,minHeight:52}]}>
          <View style={[styles.swatch,{backgroundColor:modes[key][2],borderWidth:1,borderColor:ink}]}/>
          <Text style={[styles.heading,{flex:1}]}>{t(modes[key][0])}</Text>
          {!profile && key===mode && <Text style={styles.heading}>✓</Text>}
        </Pressable>)}
      <Text accessibilityRole="header" style={styles.section}>{t('Hráči')}</Text>
      {profiles.map(p=><Pressable accessibilityRole="button" key={p.id} onPress={()=>{
        drawer.current?.closeDrawer();close();setLimit(10);setSelected(p.id);
      }} style={[styles.item,{paddingHorizontal:14,minHeight:52,backgroundColor:p.id===selected?'#E7F5EF':'transparent'}]}>
        <Text style={[styles.heading,{flex:1}]}>{p.name}</Text><Text style={styles.secondary}>›</Text>
      </Pressable>)}
      <View style={{marginVertical:10}}><Button label={t('＋  Přidat hráče')} disabled={!library} onPress={()=>addPlayer(false)}/></View>
      <Row label={t('Jazyk aplikace')} value={en?'English':'Čeština'} onPress={()=>{drawer.current?.closeDrawer();setSheet('language');}}/>
  </>;
  const menu = () => <SafeAreaView style={styles.safe}>
    <ScrollView contentContainerStyle={{paddingHorizontal:18,paddingVertical:14}}>{menuItems()}</ScrollView>
  </SafeAreaView>;

  const page = <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content"/>
    {!idle && <TrainingKeepAwake/>}
    <View style={[styles.row,styles.frame,{paddingVertical:8}]}>
      <Pressable accessibilityLabel={t('Hry a hráči')} accessibilityRole="button" disabled={!idle}
        onPress={()=>drawer.current ? drawer.current.openDrawer() : setSheet('games')}
        style={[styles.row,{minHeight:48,minWidth:48,gap:12}]}>
        {idle && <View style={{gap:5}}>{[22,16,22].map((w,i)=><View key={i} style={{width:w,height:2.5,borderRadius:2,backgroundColor:ink}}/>)}</View>}
        <Text style={styles.heading}>{idle?'':t('Trénink')}</Text>
      </Pressable>
      <View style={styles.row}><Image source={require('./assets/icon.png')} style={{width:30,height:30,borderRadius:9}}/>
        <Text style={styles.heading}>Reaction Lights</Text></View>
    </View>
    {profile ? <ScrollView key={profile.id} contentContainerStyle={[styles.content,styles.frame]}>
      <Pressable style={{minHeight:44,justifyContent:'center'}} onPress={()=>setSelected('')} accessibilityRole="button">
        <Text style={styles.heading}>‹  {name}</Text>
      </Pressable>
      <Text style={styles.title}>{profile.name}</Text>
      <View style={styles.row}>
        <Button label={t('Přejmenovat')} onPress={()=>{setRenaming(true);setDraft(profile.name);setSheet('new');}}/>
        <Pressable accessibilityRole="button" style={{minHeight:48,justifyContent:'center'}} onPress={deletePlayer}>
          <Text style={{color:'#A42B40',fontWeight:'600',fontSize:16}}>{t('Smazat hráče')}</Text>
        </Pressable>
      </View>
      <ReactionChart en={en} history={profile.history??[]} open={index=>{setHistoryIndex(index);setSheet('history');}}/>
      <Statistics en={en} name={t('Celkem')} data={Object.values(profile.games).reduce(combine,empty)}/>
      {(Object.keys(modes) as Mode[]).map(k=>profile.games[k] &&
        <Statistics en={en} key={k} name={t(modes[k][0])} data={profile.games[k]!}/>)}
      <Text style={styles.heading}>{t('Historie')}</Text>
      {Object.values(profile.games).reduce((n,g)=>n+g.games,0)>(profile.history?.length??0) &&
        <Text style={styles.secondary}>{t('Starší hry jsou zahrnuté jen v souhrnu.')}</Text>}
      {!profile.history?.length && <Text style={styles.secondary}>{t('Zatím žádná historie.')}</Text>}
      <View>{profile.history?.slice(0,limit).map((h,i)=>
        <Row key={i} label={t(modes[h.mode][0])} value={dateLabel(h.date)} onPress={()=>{setHistoryIndex(i);setSheet('history');}}/>)}</View>
      {(profile.history?.length??0)>limit && <Button label={t('Zobrazit další')} onPress={()=>setLimit(limit+10)}/>}
      {!!problem && <Text style={styles.secondary}>{t(problem)}</Text>}
    </ScrollView> : <>
    <ScrollView contentContainerStyle={[styles.content,styles.frame]} key={mode}>
      <View style={[styles.hero,{backgroundColor:tint}]}>
        {idle ? <Pods mode={mode} color={settings.color}/> :
          <Text style={styles.big}>{battle ? battle.seconds+' s' : results.secondsLeft !== undefined ? results.secondsLeft+' s' :
            mode==='ten' ? (scores.length+results.misses)+'/10' : mode==='rush' ? (3-results.misses)+' ♥' : seconds(scores.at(-1))}</Text>}
        <Text accessibilityRole="header" style={styles.title}>{name}</Text>
        <Text style={styles.copy}>{idle ? description : t(results.message)}</Text>
      </View>
      {showResults && <View style={{gap:10}}>
        {idle && report ? <Row label={t('Poslední výsledek')} value={t('Podrobnosti')} onPress={()=>setSheet('report')}/> :
          <Text style={styles.heading}>{t('Skóre')}</Text>}
        <View style={styles.row}>
          {battle ? battle.points.map((value,i)=><Metric key={i} label={[playerName(currentSeats.current[i]),t(COLORS[colors[i]].label)].filter(Boolean).join(" · ")} value={String(value)}/>) :
            <><Metric label={t('Zásahy')} value={String(scores.length)}/>
            <Metric label={t('Průměr')} value={seconds(avg)}/>
            <Metric label={t('Nejlepší')} value={seconds(scores.length?scores.reduce((a,b)=>Math.min(a,b)):undefined)}/></>}
        </View>
        {!battle && <Text style={styles.secondary}>{t('Bez zásahu')} {results.misses}   ·   {t('Poslední čas')} {seconds(scores.at(-1))}</Text>}
      </View>}
      <View>
        <Row label={t('Světla')} value={results.searching?t('Hledám…'):ready+(en?' / 6 connected':' / 6 připojeno')} onPress={()=>setSheet('lights')}/>
        {idle && <Row label={t('Hráči')} value={seats.some(Boolean)?seats.map(id=>playerName(id)??t('Host')).join(' · '):t('Rychlá hra')} onPress={()=>setSheet('assign')}/>}
        {idle && mode==='standard' && <Row label={t('Časování')} value={(timing.duration?timing.duration+' s':t('Bez limitu'))+' · '+delay(timing.delay)} onPress={()=>setSheet('timing')}/>}
        {idle && mode==='battle' && <Row label={t('Souboj')} value={players+(en?' players · ':' hráči · ')+duration+' s'} onPress={()=>setSheet('battle')}/>}
        {idle && <Row label={t('Zásah')} value={t(SENSORS[settings.sensor].label)} color={!multi?settings.color:undefined} onPress={()=>setSheet('settings')}/>}
      </View>
      {idle && <View style={styles.row}>
        <Text style={[styles.copy,{flex:1}]}>{t('Ukázat výsledky na konci')}</Text>
        <Switch accessibilityLabel={t('Ukázat výsledky na konci')} disabled={!library} value={library?.showResults??false}
          onValueChange={showResults=>library && persist({...library,showResults})}/>
      </View>}
      {!!problem && <Text accessibilityLiveRegion="polite" style={styles.secondary}>{t(problem)}</Text>}
      {idle && results.message!==initialSnapshot.message && (results.lastMode===mode || !ready || results.searching || !results.lastMode) &&
        <Text accessibilityLiveRegion="polite" style={styles.secondary}>{t(results.message)}</Text>}
    </ScrollView>
    <View style={[styles.frame,{gap:10,paddingVertical:14}]}>
      {idle ? <>
        {ready<needed && <Text style={[styles.secondary,{textAlign:'center'}]}>{ready===0?t('Zapni světla krátkým stiskem tlačítka.'):en?'You need at least '+needed+' lights.':'Potřebuješ alespoň '+needed+' světla.'}</Text>}
        <Button primary label={ready>=needed?t('Spustit trénink'):results.searching?t('Hledám světla…'):t('Najít světla')} disabled={ready<needed && results.searching} onPress={ready>=needed?start:search}/>
      </> : <>
        {results.phase==='paused' && <Button primary label={t('Pokračovat')} disabled={!results.canResume} onPress={()=>trainer.current?.resume()}/>}
        <Button label={t('Ukončit')} onPress={()=>trainer.current?.stop()}/>
      </>}
    </View>
    </>}
    <Modal visible={!!sheet} transparent animationType="fade" onRequestClose={close}>
      <View style={{flex:1,justifyContent:sheet==='new'?'flex-start':'flex-end',paddingTop:sheet==='new'?32:0,backgroundColor:'#10192D55'}}>
        <Pressable accessibilityLabel={t('Zavřít')} style={StyleSheet.absoluteFill} onPress={close}/>
        <SafeAreaView edges={['bottom']} style={[styles.sheet,sheet==='new' && {marginHorizontal:12,borderRadius:24}]}>
          <ScrollView keyboardShouldPersistTaps="handled" key={sheet} contentContainerStyle={styles.content}>
            {sheet==='games' && menuItems()}
            {sheet==='language' && <Choices title={t('Jazyk aplikace')} items={['cs','en'] as ('cs'|'en')[]}
              selected={en?'en':'cs'} label={key=>key==='cs'?'Čeština':'English'}
              change={language=>library && persist({...library,language})}/>}
            {sheet==='history' && entry && profile && <>
              <Text style={styles.title}>{t(modes[entry.mode][0])}</Text>
              <Text style={styles.copy}>{dateLabel(entry.date)} · {seconds(entry.stats.activeMs)}</Text>
              {entry.points && <>
                <Text style={styles.heading}>{entry.stats.wins?t('Výhra'):entry.stats.draws?t('Remíza'):t('Prohra')}</Text>
                {entry.points.map((points,i)=><Text key={i} style={[styles.copy,i===entry.seat && {fontWeight:'800'}]}>
                  {t(COLORS[colors[i]].label)} · {playerName(entry.opponents?.[i]??'')??t('Host')} · {points}
                </Text>)}
              </>}
              <Statistics en={en} single name={profile.name} data={entry.stats}/>
              {!!entry.times.length && <>
                <Text style={styles.heading}>{t('Časy zásahů')}</Text>
                <Text style={styles.copy}>{entry.times.map(ms=>seconds(ms)).join('  ·  ')}</Text>
              </>}
            </>}
            {sheet==='new' && <>
              <Text style={styles.title}>{renaming?t('Přejmenovat'):t('Přidat hráče')}</Text>
              <TextInput autoFocus returnKeyType="done" accessibilityLabel={t('Jméno hráče')} placeholder={t('Jméno hráče')} placeholderTextColor="#596375"
                style={[styles.chip,styles.copy]} maxLength={24} value={draft} onChangeText={setDraft} onSubmitEditing={createPlayer}/>
              {duplicate && <Text style={styles.secondary}>{t('Toto jméno už v seznamu je.')}</Text>}
              <Button primary label={renaming?t('Uložit'):t('Přidat hráče')} disabled={!normalized||duplicate} onPress={createPlayer}/>
            </>}
            {sheet==='assign' && <>
              <Text style={styles.title}>{t('Hráči')}</Text>
              <Text style={styles.secondary}>{t('Rychlá hra je anonymní. Výsledky se ukládají jen vybraným hráčům.')}</Text>
              {seats.map((id,i)=><Choices key={i} title={mode==='battle'?t(COLORS[colors[i]].label):name}
                items={['',...profiles.map(p=>p.id).filter(k=>k===id||!seats.includes(k))]} selected={id}
                label={k=>playerName(k)??t('Rychlá hra')} change={k=>setAssignments({...assignments,[mode]:seats.map((old,j)=>j===i?k:old)})}/>)}
              <Button label={t('＋  Přidat hráče')} disabled={!library} onPress={()=>addPlayer(true)}/>
            </>}
            {sheet==='report' && report && <>
              <Text style={styles.title}>{t(modes[report.result.lastMode!][0])}</Text>
              <Text style={styles.copy}>{t(report.result.message)} {t('Čas ve hře')} {seconds(report.result.elapsedMs)}</Text>
              {report.ids.map((id,i)=>({id,i,data:summarize(report.result,i)}))
                .sort((a,b)=>b.data.hits-a.data.hits).map(({id,i,data})=>
                <Statistics en={en} key={i} single name={[playerName(id),report.result.battle?t(COLORS[colors[i]].label):undefined].filter(Boolean).join(' · ')||t('Rychlá hra')} data={data}/>)}
            </>}
            {sheet==='timing' && <>
              <Text style={styles.title}>{t('Časování')}</Text>
              <Choices title={t('Délka tréninku')} items={[0,30,60,120,300]} selected={timing.duration}
                label={v=>v?v+' s':t('Bez limitu')} change={duration=>setTiming({...timing,duration})}/>
              <Choices title={t('Prodleva mezi cíli')} items={[false,true]} selected={timing.random}
                label={v=>v?t('Náhodná'):t('Stálá')} change={random=>setTiming({...timing,random})}/>
              <Choices items={[250,500,1000,2000,4000]} selected={timing.delay}
                label={delay} change={delay=>setTiming({...timing,delay})}/>
              <Choices title={t('Čas na zásah')} items={[1000,2000,3000,5000,10000]} selected={timing.limit}
                label={v=>format(v)+' s'} change={limit=>setTiming({...timing,limit})}/>
            </>}
            {sheet==='settings' && <>
              <Text style={styles.title}>{t('Zásah')}</Text>
              {!multi && <Choices title={t('Barva cíle')} items={colors} selected={settings.color} label={c=>t(COLORS[c].label)} change={color=>setSettings({...settings,color})}/>}
              <Choices title={t('Senzor')} items={sensors} selected={settings.sensor} label={s=>t(SENSORS[s].label)} change={sensor=>setSettings({...settings,sensor})}/>
              <View style={styles.row}><Text style={styles.copy}>{t('Pípnutí při rozsvícení')}</Text>
                <Switch accessibilityLabel={t('Pípnutí')} value={settings.beep} onValueChange={beep=>setSettings({...settings,beep})}/></View>
            </>}
            {sheet==='battle' && <>
              <Text style={styles.title}>{t('Souboj barev')}</Text>
              <Choices title={t('Počet hráčů')} items={[2,3]} selected={players} label={v=>v+(en?' players':' hráči')} change={v=>{setPlayers(v);setAssignments({...assignments,battle:seats.slice(0,v)});}}/>
              <Text style={styles.copy}>{colors.slice(0,players).map(c=>t(COLORS[c].label)).join(' · ')}</Text>
              <Choices title={t('Časový limit')} items={[30,60,90]} selected={duration} label={v=>v+' s'} change={v=>setDuration(v)}/>
            </>}
            {sheet==='lights' && <>
              <Text style={styles.title}>{t('Světla')}</Text>
              {results.lights.map(l=><Text key={l.id} style={styles.copy}>{l.number} · {l.state==='ready'?t('Připojeno'):l.state==='lost'?t('Odpojeno'):t('Připojuji…')}</Text>)}
              <Text style={styles.secondary}>{t(results.message)}</Text>
              <Button label={results.searching?t('Hledám…'):t('Najít světla')} onPress={search} disabled={results.searching}/>
            </>}
          </ScrollView>
          <View style={{padding:18}}><Button primary={sheet!=='new'} label={sheet==='new'?t('Zrušit'):t('Hotovo')}
            onPress={()=>sheet==='new' && !renaming && fromAssign?setSheet('assign'):close()}/></View>
        </SafeAreaView>
      </View>
    </Modal>
  </SafeAreaView>;
  return Platform.OS==='android' ? <DrawerLayoutAndroid ref={drawer} drawerWidth={width}
    drawerLockMode={idle?'unlocked':'locked-closed'} renderNavigationView={menu}>{page}</DrawerLayoutAndroid> : page;
}

function Choices<T extends string|number|boolean>({title,items,selected,label,change}:{
  title?:string;items:T[];selected:T;label:(v:T)=>string;change:(v:T)=>void
}) {
  return <View style={{gap:10}}>
    {title && <Text style={styles.heading}>{title}</Text>}
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
      {items.map(v=><Pressable key={String(v)} accessibilityRole="radio" accessibilityState={{checked:v===selected}}
        onPress={()=>change(v)} style={[styles.chip,v===selected && {backgroundColor:ink}]}>
        <Text style={[styles.copy,v===selected && {color:'white'}]}>{label(v)}</Text>
      </Pressable>)}
    </View>
  </View>;
}

function Row({label,value,onPress,color}:{label:string;value:string;onPress:()=>void;color?:Color}) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>[styles.item,pressed && styles.dim]}>
    <Text style={[styles.heading,{flexShrink:1}]}>{label}</Text>
    <View style={{flex:1}}/>
    {color && <View style={[styles.swatch,{backgroundColor:COLORS[color].swatch}]}/>}
    <Text style={[styles.secondary,{flexShrink:1,textAlign:'right'}]}>{value}</Text>
    <Text style={{fontSize:26,color:ink}}>›</Text>
  </Pressable>;
}

function Hex({size,y,color}:{size:number;y:number;color:string}) {
  const h=size*.62, edge=size*.22;
  const side={borderTopWidth:h/2,borderBottomWidth:h/2,borderColor:'transparent'};
  return <View style={{position:'absolute',flexDirection:'row',transform:[{translateY:y}]}}>
    <View style={[side,{borderRightWidth:edge,borderRightColor:color}]}/>
    <View style={{width:size-edge*2+1,height:h,marginHorizontal:-.5,backgroundColor:color}}/>
    <View style={[side,{borderLeftWidth:edge,borderLeftColor:color}]}/>
  </View>;
}

function Pods({mode,color}:{mode:Mode;color:Color}) {
  const values = mode==='sequence'?[1,2,3]:mode==='shuffle'?[2,3,1]:mode==='ten'?['',10,'']:['','',''];
  return <View accessible={false} importantForAccessibility="no-hide-descendants"
    style={{height:132,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:10}}>
    {values.map((v,i)=>{
      const active=i===1;
      const size=active?92:66;
      const fill=mode==='battle'?COLORS[colors[i]].swatch:mode==='difference'?(active?'#FF8088':'#79A8FE'):active?COLORS[color].swatch:'#EFF4F7';
      return <View key={i} style={{width:size,height:size,marginTop:active?0:38,alignItems:'center',justifyContent:'center'}}>
        {active && [-36,0,36].map(angle=><View key={angle} style={{position:'absolute',height:124,transform:[{rotate:angle+'deg'}]}}>
          <View style={{width:4,height:12,borderRadius:3,backgroundColor:ink}}/></View>)}
        <Hex size={size} y={5} color={ink}/>
        <Hex size={size} y={-4} color={ink}/>
        <Hex size={size-5} y={-4} color="#FFFEFA"/>
        <Hex size={size*.76} y={-4} color={ink}/>
        <Hex size={size*.76-4} y={-4} color={fill}/>
        <Text style={[styles.heading,{top:-4}]}>{v}</Text>
      </View>;
    })}
  </View>;
}

function Metric({label,value}:{label:string;value:string}) {
  return <View style={{flex:1}}><Text style={styles.heading}>{value}</Text><Text style={styles.secondary}>{label}</Text></View>;
}

export default function App() {
  return <SafeAreaProvider><TrainingScreen/></SafeAreaProvider>;
}

const ink='#192438';
const styles=StyleSheet.create({
  section:{fontSize:20,fontWeight:'800',color:ink,marginTop:18,marginBottom:8},
  safe:{flex:1,backgroundColor:'#FCFCFA'},
  frame:{width:'100%',maxWidth:550,alignSelf:'center',paddingHorizontal:21},
  content:{padding:20,gap:20},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  item:{flexDirection:'row',alignItems:'center',minHeight:66,gap:10,borderBottomWidth:1,borderColor:'#E4E7EA',paddingVertical:8,borderRadius:10},
  title:{fontSize:31,letterSpacing:-1,fontWeight:'800',color:ink},
  big:{fontSize:54,fontWeight:'800',color:ink,fontVariant:['tabular-nums']},
  heading:{fontSize:17,fontWeight:'700',color:ink},
  copy:{fontSize:16,lineHeight:23,color:ink},
  secondary:{fontSize:15,color:'#536072',lineHeight:21},
  hero:{paddingHorizontal:23,paddingTop:15,paddingBottom:24,borderRadius:30,gap:6},
  button:{backgroundColor:'#E9EDF2',borderRadius:18,minHeight:56,justifyContent:'center',alignItems:'center'},
  buttonText:{fontSize:17,fontWeight:'700',color:ink},
  primary:{backgroundColor:ink},
  primaryText:{color:'white'},
  dim:{opacity:0.55},
  chip:{backgroundColor:'#EEF0F4',borderRadius:14,minHeight:48,paddingHorizontal:14,justifyContent:'center'},
  swatch:{width:16,height:16,borderRadius:8},
  sheet:{maxHeight:'90%',backgroundColor:'#FCFCFA',borderTopLeftRadius:28,borderTopRightRadius:28},
});


function Statistics({name,data:d,single=false,en}:{name:string;data:Stats;single?:boolean;en:boolean}) {
  const t=en?translate:original;
  const seconds=(value?:number)=>displaySeconds(value,en);
  const attempts = d.hits+d.misses;
  return <View style={{gap:10,padding:16,backgroundColor:'#EFF3F6',borderRadius:18}}>
    <Text style={styles.heading}>{name}</Text>
    {!single && <Text style={styles.secondary}>{t('Počet her')} {d.games} · {t('Ve hře')} {Math.floor(d.activeMs/60000)} min {Math.floor(d.activeMs/1000)%60} s</Text>}
    <View style={styles.row}>
      <Metric label={d.battles && d.battles===d.games?t('Body'):t('Zásahy')} value={String(d.hits)}/>
      <Metric label={t('Průměr')} value={seconds(d.hits?d.totalMs/d.hits:undefined)}/>
      <Metric label={t('Nejlepší')} value={seconds(d.best)}/>
    </View>
    {!!d.hits && <Text style={styles.secondary}>{t('Nejpomalejší zásah')} {seconds(d.slowest)}</Text>}
    {d.battles<d.games && <Text style={styles.secondary}>{t('Bez zásahu')} {d.misses}{attempts && !d.battles?' · '+t('Úspěšnost')+' '+Math.round(100*d.hits/attempts)+' %':''}</Text>}
    {!!d.battles && !single && <Text style={styles.secondary}>{t('Výhry')} {d.wins} · {t('Remízy')} {d.draws} · {t('Prohry')} {d.battles-d.wins-d.draws}</Text>}
  </View>;
}







