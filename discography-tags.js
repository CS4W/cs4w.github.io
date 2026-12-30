(function(){
  'use strict';

  function parseCsv(text){
    var rows=[],row=[],cell='',quoted=false;
    for(var i=0;i<text.length;i++){
      var ch=text[i],next=text[i+1];
      if(quoted){
        if(ch==='"'&&next==='"'){cell+='"';i++;}
        else if(ch==='"'){quoted=false;}
        else{cell+=ch;}
      }else if(ch==='"'){quoted=true;}
      else if(ch===','){row.push(cell);cell='';}
      else if(ch==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}
      else{cell+=ch;}
    }
    if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row);}
    return rows;
  }

  function objects(rows){
    if(!rows.length)return [];
    var headers=rows[0].map(function(value){return String(value||'').trim();});
    return rows.slice(1).map(function(row){
      var item={};
      headers.forEach(function(header,index){item[header]=row[index]==null?'':row[index];});
      return item;
    });
  }

  function value(row,names){
    for(var i=0;i<names.length;i++){
      var found=row[names[i]];
      if(found!=null&&String(found).trim()!=='')return String(found).trim();
    }
    return '';
  }

  function enabled(row){
    var flag=value(row,['表示','enabled','value']).toLowerCase();
    return !/^(false|0|off|no|非表示)$/.test(flag);
  }

  function splitValues(raw){
    var seen={};
    return String(raw||'').split(/[,，、;；|]/).map(function(tag){return tag.trim();}).filter(function(tag){
      var key=tag.toLowerCase();
      if(!key||seen[key])return false;
      seen[key]=true;
      return true;
    });
  }

  function keyFor(label){
    return String(label||'').trim().toLowerCase().replace(/\s+/g,'-');
  }

  function fallbackLabels(track,field){
    var genreLabels={
      'gothic-hardcore':'Gothic Hardcore','artcore':'Artcore','bass-house':'Bass House',
      'dubstep':'Dubstep','midtempo':'Midtempo','gothic':'Gothic','frenchcore':'Frenchcore',
      'piano':'Piano','ambient':'Ambient','gothic-hitech':'Gothic Hi-Tech'
    };
    var gameLabels={
      'dynamix':'Dynamix','takumi3':'TAKUMI³','orzmic':'Orzmic','lanota':'Lanota',
      'osu':'osu!','musynx':'MUSYNX','dancerai13':'DanceRail3','berry-melody':'Berry Melody'
    };
    var labels=field==='genre'?genreLabels:gameLabels;
    return String(track[field]||'').split(/[|,]/).map(function(item){
      var key=item.trim().toLowerCase();
      return labels[key]||item.trim();
    }).filter(Boolean);
  }

  function setClassification(track,field,labels){
    track[field+'Labels']=labels;
    track[field]=labels.map(keyFor).join('|');
  }

  function prepareTracks(){
    var tracks=Array.isArray(window.CS4W_TRACKS)?window.CS4W_TRACKS:[];
    tracks.forEach(function(track){
      setClassification(track,'genre',fallbackLabels(track,'genre'));
      setClassification(track,'game',fallbackLabels(track,'game'));
    });
    return tracks;
  }

  function videoId(input){
    if(/^[A-Za-z0-9_-]{11}$/.test(input))return input;
    var url;
    try{url=new URL(input);}catch(error){return '';}
    var match=url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/);
    var id='';
    if(url.hostname==='youtu.be')id=url.pathname.split('/')[1];
    else if(/(^|\.)youtube\.com$/.test(url.hostname)){
      id=match?match[1]:url.searchParams.get('v');
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id)?id:'';
  }

  function trackDate(input){
    var match=input.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})$/);
    if(!match)return '';
    var year=Number(match[1]),month=Number(match[2]),day=Number(match[3]);
    var date=new Date(Date.UTC(year,month-1,day));
    if(date.getUTCFullYear()!==year||date.getUTCMonth()+1!==month||date.getUTCDate()!==day)return '';
    return [match[1],match[2].padStart(2,'0'),match[3].padStart(2,'0')].join('/');
  }

  function applySheetTracks(rows){
    var tracks=window.CS4W_TRACKS;
    var byId=new Map(),byName=new Map();
    tracks.forEach(function(track){
      byId.set(track.ytId,track);
      byName.set(track.name.trim().toLowerCase(),track);
    });
    rows.forEach(function(row){
      var mode=value(row,['mode']).toLowerCase();
      if((mode&&mode!=='track_tags')||!enabled(row))return;
      var rawId=value(row,['曲ID（YouTube ID）','YouTube ID','ytId','track_id']);
      var id=videoId(rawId);
      var name=value(row,['曲名','作品名','title','name']);
      // 既存のSoundCloud用IDも照合し、動画IDの大文字・小文字は区別する。
      var track=rawId?byId.get(id||rawId):byName.get(name.toLowerCase());
      if(!track){
        var date=trackDate(value(row,['日付','date']));
        var publish=/^(true|1|on|yes|表示)$/i.test(value(row,['表示','enabled']));
        if(!publish||!id||!name||!date)return;
        track={ytId:id,name:name,date:date,sourceIndex:tracks.length};
        tracks.push(track);
        byId.set(id,track);
        byName.set(name.toLowerCase(),track);
      }
      setClassification(track,'genre',splitValues(value(row,['ジャンル（複数はカンマ区切り）','ジャンル','genre'])));
      setClassification(track,'game',splitValues(value(row,['ゲーム（複数はカンマ区切り）','ゲーム','game'])));
    });
    return tracks;
  }

  function start(){
    var url=(window.CS4W_SHEET_URLS||{}).discography;
    window.CS4W_TRACKS=prepareTracks();
    if(!url)return Promise.resolve([]);
    var fresh=new URL(url,location.href);
    fresh.searchParams.set('_',String(Date.now()));
    return fetch(fresh.href,{cache:'no-store'}).then(function(response){
      if(!response.ok)throw new Error('Discography classification sheet load failed');
      return response.text();
    }).then(function(text){return applySheetTracks(objects(parseCsv(text)));}).catch(function(error){
      console.warn('[discography-classifications]',error.message);
      return [];
    });
  }

  window.CS4W_DISCOGRAPHY_TAGS_PROMISE=start();
})();
