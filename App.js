import React,{useEffect,useRef,useState} from 'react';
import * as Intent from 'expo-intent-launcher';
import {Alert,ActivityIndicator,Pressable,StatusBar,StyleSheet,Text,View,BackHandler} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import {File} from 'expo-file-system';
import * as FS from 'expo-file-system/legacy';
import {WebView} from 'react-native-webview';

const uri='file:///android_asset/jhr/index.html',source={uri};
const types={pdf:'application/pdf',json:'application/json',dxf:'application/dxf'};
function Viewer(){
  const web=useRef(null),locked=useRef(false);
  const [generation,reload]=useState(0),[state,set]=useState('Chargement…'),[error,fail]=useState('');
  function send(data){web.current?.postMessage(JSON.stringify(data));}
  useEffect(()=>{
    const back=BackHandler.addEventListener('hardwareBackPress',()=>{if(error)return false;send({back:true});return true;});
    return ()=>back.remove();
  },[error]);
  useEffect(()=>{
    if(state!=='Chargement…')return;
    const timeout=setTimeout(()=>fail('Démarrage interrompu. Vérifie Android System WebView.'),25000);
    return ()=>clearTimeout(timeout);
  },[state,generation]);
  async function receive(event){
    let msg;try{msg=JSON.parse(event.nativeEvent.data);}catch{return;}
    if(msg.ready){set('');return;}
    if(msg.exit){BackHandler.exitApp();return;}
    if(msg.error){send({notice:msg.error});set('');return;}
    if(msg.dims){set('');send({loaded:msg});return;}
    if(locked.current||(!msg.pick&&!msg.save))return;
    locked.current=true;
    let cached,reading=false;
    try{
      if(msg.pick){
        const result=await DocumentPicker.getDocumentAsync({type:'*/*',copyToCacheDirectory:true,multiple:false});
        if(result.canceled)return;
        const asset=result.assets[0];
        cached=new File(asset.uri);
        const json=/\.json$/i.test(asset.name);
        if(!json&&!/\.(stp|step)$/i.test(asset.name))throw Error('Choisis un fichier STEP, STP ou JSON JHR.');
        if((asset.size??cached.size)>(json?2:12)*1024*1024)throw Error('Fichier trop volumineux.');
        if(json){send({design:await cached.text()});return;}
        set('Lecture du STEP…');
        const data=await cached.base64();
        if(!data)throw Error('Fichier vide.');
        send({start:true,name:asset.name});
        for(let i=0;i<data.length;i+=65536){
          send({chunk:data.slice(i,i+65536)});
          if(i%524288===0)await new Promise(r=>setTimeout(r,5));
        }
        reading=true;send({end:true});
      }else{
        const {format,data,name}=msg.save;
        if(!Object.hasOwn(types,format)||!data||typeof data!=='string')throw Error('Format non reconnu.');
        const permission=await FS.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if(!permission.granted)return;
        set('Enregistrement…');
        const filename=String(name||'Tole').replace(/[^a-zA-Z0-9À-ÿ _-]/g,'_').slice(0,100)+'.'+format;
        const dest=await FS.StorageAccessFramework.createFileAsync(permission.directoryUri,filename,types[format]);
        await FS.writeAsStringAsync(dest,data,{encoding:FS.EncodingType.Base64});
        if(format==='pdf'){
          Alert.alert('Plan PDF enregistré',filename,[
            {text:'Fermer',style:'cancel'},
            {text:'Ouvrir',onPress:async()=>{
              try{await Intent.startActivityAsync('android.intent.action.VIEW',{data:dest,type:types.pdf,flags:1});}
              catch{Alert.alert('PDF enregistré','Impossible de l’ouvrir ici. Ouvre le fichier avec un lecteur PDF depuis le dossier choisi.');}
            }}
          ]);
        }else send({notice:'Enregistré · '+filename});
      }
    }catch(e){send({notice:e.message||'Fichier inaccessible.'});}
    finally{
      if(cached?.uri?.includes('/cache/DocumentPicker/')){try{cached.delete();}catch{}}
      if(!reading)set('');
      locked.current=false;
    }
  }
  return <SafeAreaView style={{flex:1,backgroundColor:'#0b141d'}}>
    <StatusBar barStyle="light-content"/>
    <WebView ref={web} key={generation} style={{flex:1,backgroundColor:'#101d28'}} source={source}
      originWhitelist={['file://*']} onShouldStartLoadWithRequest={r=>r.url===uri||r.url==='about:blank'}
      onMessage={receive} onError={()=>fail('La vue locale ne s’ouvre pas.')}
      onRenderProcessGone={()=>{fail('Le rendu a été interrompu.');return true;}}
      javaScriptEnabled allowFileAccess={false} allowFileAccessFromFileURLs={false}
      allowUniversalAccessFromFileURLs={false} domStorageEnabled thirdPartyCookiesEnabled={false}
      setBuiltInZoomControls={false} overScrollMode="never" />
    {!!(state||error)&&<View style={[StyleSheet.absoluteFillObject,{backgroundColor:'#101d28',alignItems:'center',justifyContent:'center',gap:16}]}>
      {!error&&<ActivityIndicator size="large" color="#79daca"/>}
      <Text style={{color:'white'}}>{error||state}</Text>
      {!!error&&<Pressable onPress={()=>{fail('');set('Chargement…');reload(i=>i+1);}}><Text style={{color:'#79daca',padding:16}}>Réessayer</Text></Pressable>}
    </View>}
  </SafeAreaView>;
}
export default function App(){return <SafeAreaProvider><Viewer/></SafeAreaProvider>;}
