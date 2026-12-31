const VS=`#version 300 es
precision highp float;layout(location=0)in vec3 p;layout(location=1)in float s;layout(location=2)in vec4 n;layout(location=3)in vec4 t;uniform mat4 VP;uniform mat3 R;uniform vec3 O;uniform float Z,FY,MR,SH;out vec3 vO,vN,vW,vK;flat out float vS;out float vA;out vec4 vT;
void main(){vT=t*2.7305;vO=p*2.7305;vK=n.xyz;vS=s;vA=n.w;vec3 w=R*(vO*Z)+O;vN=R*n.xyz;if(SH>.5){vW=w;gl_Position=vec4(w.x/1.7,w.z/1.7,0,1);return;}if(MR>.5){w.y=2.*FY-w.y;vN.y=-vN.y;}vW=w;gl_Position=VP*vec4(w,1);}`;
const ENV=`
vec3 lin(vec3 c){return c*c*(.35+.65*c);}
float sb(vec3 r,vec3 c,vec2 s,float e){c=normalize(c);float d=dot(r,c);if(d<=.02)return 0.;vec3 u=normalize(cross(vec3(0,1,0),c)),v=cross(c,u),q=r/d;vec2 a=vec2(dot(q,u),dot(q,v)),k=smoothstep(s+e,s-e,abs(a));return k.x*k.y;}
vec3 env(vec3 r,float e){float y=r.y;vec3 g=mix(BGF,mix(BGW,vec3(1),.35),smoothstep(-.35,.5,y));vec3 c=g*(.55+.35*y);
 float w=sb(r,vec3(-.95,.55,.75),vec2(.40,.55),.02+e);float mull=1.-.55*smoothstep(.03+e,.0,abs(dot(r/max(dot(r,normalize(vec3(-.95,.55,.75))),.05),normalize(cross(vec3(0,1,0),vec3(-.95,.55,.75))))))*step(e,.12);
 c+=vec3(1.,.99,.97)*5.2*w*mull;c+=vec3(.97,1.,.98)*2.6*sb(r,vec3(1.3,.35,.35),vec2(.16,.8),.03+e);c+=vec3(1)*2.2*sb(r,vec3(.1,1.,.1),vec2(.9,.5),.1+e);c+=vec3(1)*1.4*sb(r,vec3(.8,.2,-1.),vec2(.25,.9),.08+e);return c;}
vec3 lite(vec3 n){vec3 a=mix(BGF,vec3(1),.55)*.30,b=mix(BGW,vec3(1),.72)*.40;vec3 c=mix(a,b,n.y*.5+.5);float k=max(0.,(dot(n,normalize(vec3(-.62,.62,.72)))+.35)/1.35);c+=vec3(1.,.985,.96)*.72*k*k;float f=max(0.,(dot(n,normalize(vec3(.95,.2,.45)))+.3)/1.3);c+=vec3(.96,1.,.98)*.20*f*f;float t=max(0.,dot(n,normalize(vec3(.5,.45,-.9))));c+=vec3(1)*.45*t*t;float t2=max(0.,dot(n,normalize(vec3(-.8,.3,-.75))));return c+vec3(1)*.30*t2*t2;}
vec3 tone(vec3 c){c=max(c,0.);c=1.44*c*(1.+c*.12)/(1.+c*.60);return pow(c,vec3(1./2.2));}`;
const FS=`#version 300 es
precision highp float;in vec3 vO,vN,vW,vK;flat in float vS;in float vA;in vec4 vT;out vec4 o;uniform vec3 EYE,TINT,TINT2,BGW,BGF;uniform sampler2D F,K,MA,MB,XA,XB;uniform vec4 EA,EB;uniform vec2 HAS,FXS;uniform int KIND;uniform float REF,GAM,BUMP,FLIP,SH,FY,MR,RAD,NAT,DUO;uniform mat3 R;`+ENV+`
vec4 pm(int s,vec2 u,float b){return s==0?texture(MA,u,b):texture(MB,u,b);}float px(int s,vec2 u,float b){return s==0?texture(XA,u,b).a:texture(XB,u,b).a;}

float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}
float bl(float d,float w){float a=fwidth(d);return clamp(1.-(abs(d)-w)/max(a,1e-5),0.,1.)*clamp(w*2.2/max(a,1e-5),0.,1.);}
// point de couture: x le long, d la distance à la ligne; renvoie le fil et son relief
vec2 sti(float x,float d,float f){float p=fract(x*f),w=fwidth(x*f),l=smoothstep(.06,.06+w+.05,p)*smoothstep(.70+w+.05,.70,p);float t=bl(d,.0028)*mix(l,.62,smoothstep(.35,.9,w));return vec2(t,exp(-d*d/2.2e-5));}
void main(){if(SH>.5){o=vec4(exp(-max(0.,vW.y-FY)*1.25));return;}
 bool ff=gl_FrontFacing;if(FLIP>.5)ff=!ff;vec3 N=normalize(vN)*(ff?1.:-1.),V=normalize(EYE-vW),col;float nv=max(dot(N,V),0.);
 vec2 q=vec2(0);int sd=-1;vec3 T=R*vec3(1,0,0),B=R*vec3(0,1,0);
 if(KIND==0){if(vS<.5&&ff){q=vO.xy;sd=0;}if(vS>.5&&ff){q=vec2(-vO.x,vO.y);T=-T;sd=1;}}
 else if(KIND==1){if(vS<.5&&ff){q=vec2(atan(vO.x,vO.z)*RAD,vO.y);sd=0;T=R*normalize(vec3(vO.z,0,-vO.x));}}
 else if(KIND==2){if(vK.y>.9&&vS<.5){q=vec2(vO.x,-vO.z);sd=0;B=R*vec3(0,0,-1);}else if(vK.z>.9&&vS>.5){q=vO.xy;sd=1;}}
 else if(KIND==4){if(vS<1.5&&(vS<.5||vT.y<0.)){q=vT.xy;sd=0;}else if(vS>3.5&&vS<4.5){q=vT.xy;sd=1;}}
 else{if(vK.z>.9&&vS<.5&&vO.z>0.){q=vO.xy;sd=0;}else if(vK.z<-.9&&vS<.5&&vO.z<0.){q=vec2(-vO.x,vO.y);sd=1;T=-T;}}
 vec4 E=sd==0?EA:EB;vec2 mu=(q-E.xy)/E.zw*vec2(.5,-.5)+.5;bool on=sd>=0&&(sd==0?HAS.x:HAS.y)>.5&&mu.x>0.&&mu.x<1.&&mu.y>0.&&mu.y<1.;
 // couture du tour complet: pas de mélange entre les deux bords
 vec2 dx=dFdx(mu),dy=dFdy(mu);if(KIND==1){dx.x-=round(dx.x);dy.x-=round(dy.x);}vec4 g=on?(sd==0?textureGrad(MA,mu,dx,dy):textureGrad(MB,mu,dx,dy)):vec4(0);float fxa=on&&(sd==0?FXS.x:FXS.y)>.5?(sd==0?textureGrad(XA,mu,dx,dy).a:textureGrad(XB,mu,dx,dy).a):0.;
 vec3 Ns=N;float dt=1.,lb=1.,ao=vA,hard=1.;vec3 ex=vec3(0);float keep=0.,duo=0.;
 if(KIND==0){hard=0.;vec2 uv=vO.xy*vec2(.5,-.5)+.5;bool bk=vS>.5&&ff;vec3 t=bk?texture(K,uv).rgb:texture(F,uv).rgb;vec3 tb=bk?textureLod(K,uv,5.).rgb:textureLod(F,uv,5.).rgb;
  float l=dot(t,vec3(.25,.65,.1))/REF;lb=dot(tb,vec3(.25,.65,.1))/REF;float mx=max(t.r,max(t.g,t.b)),mn=min(t.r,min(t.g,t.b));if(DUO>.5){duo=smoothstep(.14,.34,(t.g-t.r)/max(t.g,.07));l=mix(l,dot(t,vec3(.25,.65,.1))/.30,duo);lb=mix(l,1.,.55);}else if(REF>.7){keep=smoothstep(.22,.4,mx-mn);l=mix(l,lb,keep);}ex=t;
  float dl=clamp(l-lb,-.5,.5);dt=pow(clamp(l/max(lb,.05),.25,1.6),GAM);N=normalize(N+BUMP*dl*(R*normalize(vec3(-.55,.62,.35))));ao=pow(clamp(lb*1.02,.12,1.12),GAM*.8);if(vS>.5&&!ff)ao*=.62;}
 float thr=0.;
 if(KIND==4){hard=0.;vec3 p1=dFdx(vW),p2=dFdy(vW);vec2 u1=dFdx(vT.xy),u2=dFdy(vT.xy);vec3 c2=cross(p2,N),c1=cross(N,p1);vec3 t=c2*u1.x+c1*u2.x,bb=c2*u1.y+c1*u2.y;float iv=inversesqrt(max(max(dot(t,t),dot(bb,bb)),1e-20));T=t*iv;B=bb*iv;
  vec2 u=vT.xy;vec2 gn=vec2(0);
  if(vS<1.5||vS>2.5){
   // sergé du coton et plis très légers
   float ph=(u.x*.82+u.y*1.)*760.,fw=fwidth(ph),k=clamp(1.5-fw*.55,0.,1.);gn+=vec2(.82,1.)*cos(ph)*.17*k;dt*=1.+.11*sin(ph)*k;float nz=vn(u*210.)*.6+vn(u*95.)*.4;dt*=1.+(nz-.5)*.10*clamp(1.4-fwidth(u.x*210.),0.,1.);
   vec2 e=vec2(.012,0),uc=vec2(vO.x+vO.z*.7,vO.y+vO.z*.35);float w0=vn(uc*7.+3.)+.5*vn(uc*15.);gn-=vec2(vn((uc+e)*7.+3.)+.5*vn((uc+e)*15.)-w0,vn((uc+e.yx)*7.+3.)+.5*vn((uc+e.yx)*15.)-w0)*1.15;
  }
  if(vS<.5||(vS>3.5&&vS<4.5)){float sm=vT.w,sg=vT.z>0.?1.:-1.,gr=exp(-sm*sm/3.2e-5);dt*=1.-.62*gr;gn.x-=sg*exp(-sm*sm/2.4e-4)*.55;
   vec2 a=sti(u.y,sm-.022,46.),b=sti(u.y,sm-.036,46.),c=sti(u.x,u.y-.052,46.);float pk=sin(u.y*74.+vn(u*18.)*7.)*exp(-sm*sm/2.2e-3)*(1.-gr);gn.y+=pk*.13;dt*=1.+pk*.05;float hi=smoothstep(1.24,1.18,u.y);a*=hi;b*=hi;thr=max(max(a.x,b.x),c.x);dt*=1.-.20*(1.-thr)*max(max(a.y,b.y),c.y);gn.x+=sg*((sm-.022)*a.y+(sm-.036)*b.y)*90.*.5;
   // œillet brodé
   vec2 ey=vec2(vT.z,u.y-.84);float rd=length(ey),aa=fwidth(rd);float ring=smoothstep(.034+aa,.034,rd),hole=smoothstep(.0115+aa,.0115,rd);if(ring>0.){float rp=clamp((rd-.0115)/.0225,0.,1.);gn+=normalize(ey+1e-5)*(rp-.5)*1.7*ring;float an=atan(ey.y,ey.x)*30.;dt=mix(dt,.94+.14*sin(an)*clamp(1.4-fwidth(an)*.3,0.,1.),ring);thr=max(thr,ring*.35);dt*=1.-.94*hole;}dt*=1.-.30*exp(-pow((rd-.037)/.005,2.));
  }
  if(vS>.5&&vS<1.5){float z=vT.z;for(int i=0;i<6;i++){float c=.040+.062*float(i);vec2 a=sti(vT.w,z-c,46.);thr=max(thr,a.x);dt*=1.-.17*(1.-a.x)*a.y;gn+=vec2(0.,-1.)*(z-c)*a.y*70.;}}
  if(vS>2.5&&vS<3.5){float y=abs(u.y-.05);if(u.y>.005&&vT.w>.99&&u.y<.1){vec2 a=sti(u.x,y-.030,46.);thr=a.x;dt*=1.-.2*(1.-a.x)*a.y;}}
  if(vS<1.5||vS>2.5)N=normalize(N-T*gn.x-B*gn.y);ao=pow(clamp(ao*1.12,0.,1.1),1.25);duo=(vS>.5&&vS<1.5)||vS>5.5?1.:0.;}
 vec3 al=mix(TINT,TINT2,duo);if(KIND==4){if(vS>4.5&&vS<5.5)al*=.55;al=mix(al,mix(al,vec3(dot(al,vec3(.33))>.45?.42:.55),.085),thr);}vec3 li=lite(N);if(KIND==4)li*=mix(1.,.90,smoothstep(.3,.8,dot(TINT,vec3(.33))))*(.74+.62*pow(max(0.,dot(N,normalize(vec3(-.5,.62,.6)))),1.2));float sheen=pow(1.-nv,3.),dk=1.-smoothstep(.0,.12,dot(al,vec3(.33)));
 if(KIND==0||(KIND==4&&(vS<1.5||vS>2.5)))col=al*li*dt*ao+mix(al,vec3(1),.25)*sheen*.11*ao+vec3(.95,1.,1.)*dk*.012*li*dt*ao;
 else if(vS>1.5&&vS<2.5){vec3 r=reflect(-V,N);vec3 e=vec3(0);for(int i=-4;i<5;i++){vec3 rr=normalize(r+vec3(sin(float(i)*2.4)*.16,float(i)*.16,cos(float(i)*2.4)*.10));e+=env(rr,.30);}e/=9.;e=mix(e,vec3(dot(e,vec3(.33))),.6);col=vec3(.66,.655,.64)*(e*.62+.10)*(.55+.45*ao);}
 else{float ro=KIND==1?NAT:.5;vec3 r=reflect(-V,N);float fr=.04+.96*pow(1.-nv,5.);vec3 aa=al;if(vS>3.5)aa=vS<4.5?vec3(.86,.85,.80):al*.30;col=aa*li*mix(ao,1.,.12);col+=env(r,ro)*fr*mix(1.,.28,smoothstep(.05,.5,ro))*(.25+.75*ao);}
 if(keep>0.)col=mix(col,lin(ex)*li,keep);
 // le logo
 if(g.a>.002||fxa>.002){vec3 lc=g.a>.003?lin(g.rgb/g.a):vec3(0);float a=g.a;vec3 pr;
  {vec3 r=reflect(-V,N);float fr=.04+.96*pow(1.-nv,5.);pr=lc*li*mix(1.,dt,hard>.5?0.:.55)*mix(1.,ao,hard>.5?.9:.55);if(hard>.5)pr+=env(r,NAT)*fr*mix(1.,.3,smoothstep(.05,.5,NAT))*(.25+.75*ao);else pr+=env(r,.35)*.012;a*=hard>.5?1.:.965;}
  if(fxa>.002){vec2 e=vec2(.0042)/vec2(1.,E.w/E.z);float hx=px(sd,mu+vec2(e.x,0),1.5)-px(sd,mu-vec2(e.x,0),1.5),hy=px(sd,mu-vec2(0,e.y),1.5)-px(sd,mu+vec2(0,e.y),1.5);vec3 Nb=normalize(Ns-(T*hx+B*hy)*1.5);vec3 r=reflect(-V,Nb);float fr=.05+.95*pow(1.-max(dot(Nb,V),0.),5.);vec3 p2=lc*lite(Nb)*mix(1.,ao,.5)+env(r,.05)*fr*1.15;float w=clamp(fxa/max(g.a,.05),0.,1.);pr=mix(pr,p2,w);}
  col=mix(col,pr,a);}
 if(on&&(sd==0?FXS.x:FXS.y)>.5){float sh=px(sd,mu-vec2(.0045,.0065),3.);col*=1.-.42*sh*(1.-g.a);}
 o=MR>.5?vec4(tone(col),1)*exp(-max(0.,FY-vW.y)*2.1):vec4(tone(col),1);}`;
const QV=`#version 300 es
layout(location=0)in vec2 p;out vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0,1);}`;
const BG=`#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform vec3 BGW,BGF,EYE;uniform vec4 CAM;uniform vec2 PT;uniform float FY,TM,BEAM,ASP,REFL,SHK;uniform sampler2D S,M;`+ENV+`
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 nd=u*2.-1.;vec3 d=normalize(vec3((nd-CAM.xy)/CAM.zw,-1.));d.yz=mat2(PT.y,-PT.x,PT.x,PT.y)*d.yz;
 vec2 c=vec2((nd.x-CAM.x)*ASP,nd.y-CAM.y);float vg=exp(-dot(c*vec2(.62,.55),c*vec2(.62,.55)));vec3 wall=mix(BGW*.34,BGW,vg);
 float ho=smoothstep(.0,-.16,d.y);vec3 fl=mix(BGF*.42,BGF*1.12,vg);vec3 col=mix(wall,fl,ho);
 // faisceaux de lumière
 vec2 p=vec2(nd.x*ASP+1.1*ASP,nd.y-1.35);float an=atan(p.x,-p.y),ds=length(p);float b=0.;b+=.85*exp(-pow((an-1.0-.02*sin(TM*.11))/.13,2.));b+=.5*exp(-pow((an-.70+.02*sin(TM*.09))/.055,2.));col+=mix(BGW,vec3(.70,.95,.46),.5)*b*BEAM*exp(-ds*.42)*(1.-.55*ho);
 if(d.y<-.001){float t=(FY-EYE.y)/d.y;vec3 w=EYE+d*t;vec2 s=w.xz/3.4+.5;float k=0.;if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.)k=.34*textureLod(S,s,2.).r+.42*textureLod(S,s,4.).r+.36*textureLod(S,s,5.3).r;col*=1.-min(.88,k*SHK);
  if(REFL>0.){vec4 r=vec4(0);for(int i=0;i<8;i++){float a=float(i)*2.4+h(gl_FragCoord.xy)*6.28;vec2 j=vec2(cos(a),sin(a))*(.001+.0022*float(i))*vec2(1./ASP,1.);r+=textureLod(M,u+j,1.6);}r/=8.;col=mix(col,r.rgb/max(r.a,.02)*r.rgb/max(r.a,.02),r.a*REFL*smoothstep(-.02,-.2,d.y)*.9);}}
 col+=(h(gl_FragCoord.xy+fract(TM))-.5)*.006;o=vec4(tone(col),1);}`;
const CP=`#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform sampler2D S;uniform vec2 RES;uniform float DP,ON;uniform vec4 B[12];uniform vec2 C[12];uniform int NB;uniform vec4 RP[4];uniform vec4 DR;
float dsd(vec2 p){vec2 q=(p-DR.xy)/max(DR.zw,1.);float k=length(q);return (k-1.)*min(DR.z,DR.w);}
vec3 wave(vec2 p){vec3 o=vec3(0);for(int i=0;i<4;i++){if(RP[i].w<=0.)continue;vec2 v=p-RP[i].xy;float d=length(v),a=RP[i].z,k=(d-a*620.*DP)/(62.*DP),e=exp(-k*k)*exp(-a*2.1)*RP[i].w*smoothstep(0.,.08,a);vec2 n=v/max(d,1.);float s=sin(k*3.4);o.xy+=n*s*e*20.*DP;o.z+=cos(k*3.4)*e*dot(n,normalize(vec2(-.6,-.8)));}return o;}
float sd(vec2 p,int i){vec2 q=abs(p-B[i].xy)-B[i].zw+C[i].x;return min(max(q.x,q.y),0.)+length(max(q,0.))-C[i].x;}
float f(vec2 p){float r=DR.z>1.?dsd(p):1e5,k=20.*DP;for(int i=0;i<NB;i++){if(C[i].y<.5)continue;float d=sd(p,i);float h=clamp(.5+.5*(r-d)/k,0.,1.);r=mix(r,d,h)-k*h*(1.-h);}return r;}
void main(){vec2 p=vec2(gl_FragCoord.x,RES.y-gl_FragCoord.y);vec3 wv=wave(p);vec2 wu=wv.xy*vec2(1.,-1.)/RES;vec3 c=texture(S,u+wu).rgb;c*=1.+wv.z*.34;if(ON<.5||(NB<1&&DR.z<2.)){o=vec4(c,1);return;}
 float d=f(p);if(d>46.*DP){o=vec4(c,1);return;}
 float e=1.5*DP;vec2 n=vec2(f(p+vec2(e,0))-f(p-vec2(e,0)),f(p+vec2(0,e))-f(p-vec2(0,e)));n/=max(length(n),1e-4);
 float sh=f(p-vec2(0,7.*DP));c*=1.-.20*exp(-max(sh,0.)/(11.*DP));
 float in_=smoothstep(.75,-.75,d);if(in_<=0.){o=vec4(c,1);return;}
 float w=24.*DP,t=clamp(-d/w,0.,1.),b=pow(1.-t,2.4);float cl=DR.z>1.?smoothstep(8.*DP,-14.*DP,dsd(p)):0.;vec2 of=-n*b*46.*DP+wv.xy-(p-DR.xy)*.16*cl;vec2 px=vec2(1.,-1.)/RES;vec3 g=vec3(0);float lo=mix(1.2,3.4,smoothstep(0.,.9,t))*(1.-.8*cl);
 for(int i=0;i<9;i++){float a=float(i)*2.39996,r=sqrt(float(i)/9.)*mix(2.,17.,smoothstep(0.,.9,t))*DP*(1.-.92*cl);vec2 j=vec2(cos(a),sin(a))*r;vec2 s0=u+(of+j)*px,s1=u+(of*1.10+j)*px,s2=u+(of*1.20+j)*px;g+=vec3(textureLod(S,s0,lo).r,textureLod(S,s1,lo).g,textureLod(S,s2,lo).b);}g/=9.;
 float y=dot(g,vec3(.3,.6,.1));g=mix(vec3(y),g,1.35);g=mix(g,vec3(.975,1.,.98),mix(.22,.81,smoothstep(.0,.55,t))*(1.-.93*cl));
 float l1=pow(max(dot(n,normalize(vec2(-.6,-.8))),0.),2.),l2=pow(max(dot(n,normalize(vec2(.6,.8))),0.),3.);float rim=smoothstep(2.6*DP,.3*DP,abs(d+1.4*DP));g+=rim*(l1*.75+l2*.42+.10);g+=.16*l1*pow(1.-t,3.);
 o=vec4(mix(c,min(g,1.),in_),1);}`;
const hex=(h)=>[1,3,5].map((i)=>{const c=parseInt(h.slice(i,i+2),16)/255;return c*c*(.35+.65*c);});
// kind 0: photo en volume, 1: objet tourné, 2: boîte
const PR={
 tee:{kind:0,tex:1,k:1,ref:.955,gam:1.7,bump:3.4,fit:1.98,oy:.05,fl:-1.12,lim:9,yaw:-.30,cm:41},
 hoodie:{kind:0,tex:1,k:1,ref:.315,gam:.62,bump:1.5,fit:2.06,oy:.02,fl:-1.17,lim:9,yaw:-.28,cm:46},
 polo:{kind:0,tex:1,k:1,ref:.955,gam:1.7,bump:3.4,fit:1.98,oy:.04,fl:-1.12,lim:9,yaw:-.30,cm:40},
 jersey:{kind:0,tex:1,k:1,duo:1,ref:.955,gam:1.7,bump:2.6,fit:2.0,oy:.05,fl:-1.12,lim:9,yaw:-.30,cm:41},
 apron:{kind:0,tex:1,k:1,ref:.325,gam:.72,bump:1.6,fit:2.1,oy:.04,fl:-1.16,lim:9,yaw:-.28,cm:46},
 cap:{kind:4,duo:1,fit:1.6,fw:2.05,oy:0,fl:-.653,lim:9,yaw:-.52,pitch:.17,ea:[0,.215,1.24,.86],eb:[0,.52,.97,.56],cm:12.6},
 tote:{kind:0,tex:1,k:1,ref:.80,gam:1.1,bump:2.2,fit:2.02,oy:.0,fl:-1.13,lim:9,yaw:-.34,cm:28},
 mug:{kind:1,rad:.56,nat:.02,fit:1.62,ox:-.12,oy:0,fl:-.683,lim:9,yaw:-.16,pitch:.13,ea:[0,.0,1.7593,.66],cm:7},
 bottle:{kind:1,rad:.30,nat:.34,fit:1.98,oy:0,fl:-.92,lim:9,yaw:-.2,pitch:.1,ea:[0,-.2,.9425,.70],cm:13.6},
 box:{kind:2,rad:1,nat:.5,fit:1.55,oy:0,fl:-.307,lim:9,yaw:-.62,pitch:.62,ea:[0,0,.802,.637],eb:[0,-.122,.76,.185],cm:19},
 book:{kind:3,rad:1,nat:.42,fit:2.02,oy:0,fl:-.9,lim:9,yaw:-.42,pitch:.1,ea:[0,0,.62,.89],eb:[0,0,.62,.89],cm:12}};
const own=(h)=>{const n=parseInt(h.slice(1),16),c=[n>>16,n>>8&255,n&255],m=(k)=>'#'+c.map((v)=>Math.round(v*k).toString(16).padStart(2,'0')).join(''),l=(c[0]*.3+c[1]*.6+c[2]*.1)/255;return{w:h,f:m(l>.7?.92:.5),b:l>.7?.12:.5,r:l>.7?.4:.55};};
const TH={green:{w:'#0C6427',f:'#053A1A',b:.60,r:.55},white:{w:'#F4F8F4',f:'#E3EBE4',b:.10,r:.40},black:{w:'#28302A',f:'#0D120E',b:.5,r:.6}};
class Studio{
 constructor(cv,url,onReady){this.cv=cv;this.url=url;this.boxes=()=>[];this.view=()=>null;const g=this.g=cv.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance'});if(!g)throw Error('webgl');
  this.s={product:'tee',tint:hex('#FFFFFF'),theme:'green',tint2:hex('#0A7F1C')};this.maps={A:{},B:{}};this.uz=1;this.px=0;this.py=0;this.th=null;this.yaw=-1.35;this.pitch=.05;this.vy=0;this.vp=0;this.ty=PR.tee.yaw;this.zoom=.6;this.tz=1;this.idle=0;this.held=null;this.tm=0;this.tx={};this.rp=[];this.dr={x:0,y:0,rx:0,ry:0,on:0};this.mesh={};this.dirty=1;
  this.pm=this.prog(VS,FS);this.pb=this.prog(QV,BG);this.pc=this.prog(QV,CP);
  this.quad=g.createVertexArray();g.bindVertexArray(this.quad);const b=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,2,g.FLOAT,false,0,0);g.bindVertexArray(null);
  this.white=this.tex1([255,255,255,255]);this.none=this.tex1([0,0,0,0]);this.sh=this.fbo(256,256,true);
  this.onReady=onReady;this.meshOf('tee');
 }
 // maillage d'un produit, avec une nouvelle tentative si le réseau coupe
 meshOf(k){const q=this.mq||(this.mq={});if(q[k])return;q[k]=1;fetch(this.url.mesh+k+this.url.v).then((r)=>{if(!r.ok)throw Error(r.status);return r.json();}).then((j)=>{this.mesh[k]=this.load(j);this.dirty=1;if(this.onReady){this.onReady();this.onReady=null;}}).catch(()=>{setTimeout(()=>{q[k]=0;},1500);});}
 prog(v,f){const g=this.g,p=g.createProgram();for(const [t,s] of [[g.VERTEX_SHADER,v],[g.FRAGMENT_SHADER,f]]){const o=g.createShader(t);g.shaderSource(o,s);g.compileShader(o);if(!g.getShaderParameter(o,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(o));g.attachShader(p,o);}g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));const u={};const n=g.getProgramParameter(p,g.ACTIVE_UNIFORMS);for(let i=0;i<n;i++){const a=g.getActiveUniform(p,i);u[a.name.replace('[0]','')]=g.getUniformLocation(p,a.name);}return{p,u};}
 load(m){const g=this.g,by=(s)=>Uint8Array.from(atob(s),(c)=>c.charCodeAt(0)),v=by(m.v),i=by(m.i),zg=this.grid(v),a=g.createVertexArray();g.bindVertexArray(a);g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,v,g.STATIC_DRAW);g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ELEMENT_ARRAY_BUFFER,i,g.STATIC_DRAW);g.enableVertexAttribArray(0);g.vertexAttribPointer(0,3,g.SHORT,true,12,0);g.enableVertexAttribArray(1);g.vertexAttribPointer(1,1,g.SHORT,false,12,6);g.enableVertexAttribArray(2);g.vertexAttribPointer(2,4,g.BYTE,true,12,8);if(m.t){g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,by(m.t),g.STATIC_DRAW);g.enableVertexAttribArray(3);g.vertexAttribPointer(3,4,g.SHORT,true,0,0);}g.bindVertexArray(null);return{a,n:i.length/2,y:m.y,zg,map:m.g?new Int16Array(by(m.g).buffer):null};}
 // relief lu dans le maillage: sert à poser les poignées exactement sur le tissu
 grid(v){const n=48,q=new Int16Array(v.buffer.slice(0)),G=[new Float32Array(n*n),new Float32Array(n*n)],C=[new Float32Array(n*n),new Float32Array(n*n)];for(let i=0;i<q.length;i+=6){const s=q[i+3];if(s>1)continue;const x=(q[i]/12000+1)/2*(n-1),y=(q[i+1]/12000+1)/2*(n-1);for(let a=0;a<2;a++)for(let b=0;b<2;b++){const X=Math.floor(x)+a,Y=Math.floor(y)+b;if(X<0||Y<0||X>=n||Y>=n)continue;const w=(1-Math.abs(x-X))*(1-Math.abs(y-Y))+1e-3;G[s][Y*n+X]+=q[i+2]/12000*w;C[s][Y*n+X]+=w;}}for(const s of[0,1]){const g=G[s],c=C[s];for(let i=0;i<n*n;i++)if(c[i])g[i]/=c[i];for(let k=0;k<n;k++){let f=0;const add=[];for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=y*n+x;if(c[i])continue;let a=0,b=0;for(const [dx,dy] of[[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<n&&Y<n&&c[Y*n+X]){a+=g[Y*n+X];b++;}}if(b)add.push([i,a/b]);else f=1;}add.forEach(([i,z])=>{g[i]=z;c[i]=1;});if(!f&&!add.length)break;}}return G;}
 zat(s,x,y){const m=this.mesh[this.s.product],n=48;if(!m)return 0;const G=m.zg[s],u=Math.max(0,Math.min(n-1.01,(x+1)/2*(n-1))),v=Math.max(0,Math.min(n-1.01,(y+1)/2*(n-1))),i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=j*n+i;return(G[k]*(1-a)+G[k+1]*a)*(1-b)+(G[k+n]*(1-a)+G[k+n+1]*a)*b;}
 tex1(c){const g=this.g,t=g.createTexture();g.bindTexture(g.TEXTURE_2D,t);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,1,1,0,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array(c));return t;}
 texImg(im,pre){const g=this.g,t=g.createTexture();g.bindTexture(g.TEXTURE_2D,t);g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!!pre);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,im);g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);g.generateMipmap(g.TEXTURE_2D);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);const e=g.getExtension('EXT_texture_filter_anisotropic');if(e)g.texParameterf(g.TEXTURE_2D,e.TEXTURE_MAX_ANISOTROPY_EXT,8);return t;}
 need(k){this.meshOf(k);const p=PR[k];if(p.kind)return true;const o=this.tx[k]||(this.tx[k]={});for(const s of p.k?['f','k']:['f'])if(o[s]===undefined){o[s]=null;const im=new Image();im.crossOrigin='anonymous';im.onload=()=>{o[s]=this.texImg(im);this.dirty=1;};im.onerror=()=>{if(!im.again){im.again=1;fetch(im.src).then((r)=>r.blob()).then((b)=>{im.src=URL.createObjectURL(b);}).catch(()=>{});}};im.src=this.url[k+'_'+s];}return !!o.f&&(!p.k||!!o.k);}
 setMap(side,c,fx){const g=this.g,m=this.maps[side],put=(o,im)=>{if(!im){return null;}const t=o||g.createTexture();g.activeTexture(g.TEXTURE7);g.bindTexture(g.TEXTURE_2D,t);g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,im);g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);g.generateMipmap(g.TEXTURE_2D);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);const e=g.getExtension('EXT_texture_filter_anisotropic');if(e)g.texParameterf(g.TEXTURE_2D,e.TEXTURE_MAX_ANISOTROPY_EXT,8);return t;};m.on=!!c;if(c)m.t=put(m.t,c);m.fx=!!fx;if(fx)m.x=put(m.x,fx);this.dirty=1;}
 ext(side){const p=PR[this.s.product];return side==='B'?(p.eb||(p.kind===0?[0,0,1,1]:p.ea)):(p.ea||[0,0,1,1]);}
 fbo(w,h,mip,ms,depth){const g=this.g,o={w,h,mip};o.t=g.createTexture();g.bindTexture(g.TEXTURE_2D,o.t);const L=mip?Math.floor(Math.log2(Math.max(w,h)))+1:1;g.texStorage2D(g.TEXTURE_2D,L,g.RGBA8,w,h);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,mip?g.LINEAR_MIPMAP_LINEAR:g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);o.f=g.createFramebuffer();g.bindFramebuffer(g.FRAMEBUFFER,o.f);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,o.t,0);
  if(ms){o.m=g.createFramebuffer();g.bindFramebuffer(g.FRAMEBUFFER,o.m);const n=Math.min(4,g.getParameter(g.MAX_SAMPLES));o.r=[g.RGBA8,g.DEPTH_COMPONENT24].map((f,i)=>{const r=g.createRenderbuffer();g.bindRenderbuffer(g.RENDERBUFFER,r);g.renderbufferStorageMultisample(g.RENDERBUFFER,n,f,w,h);g.framebufferRenderbuffer(g.FRAMEBUFFER,i?g.DEPTH_ATTACHMENT:g.COLOR_ATTACHMENT0,g.RENDERBUFFER,r);return r;});}
  else if(depth){const r=g.createRenderbuffer();g.bindRenderbuffer(g.RENDERBUFFER,r);g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT24,w,h);g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,r);o.r=[r];}
  return o;}
 kill(o){if(!o)return;const g=this.g;g.deleteTexture(o.t);g.deleteFramebuffer(o.f);if(o.m)g.deleteFramebuffer(o.m);(o.r||[]).forEach((r)=>g.deleteRenderbuffer(r));}
 thm(){const s=this.s;return s.theme==='own'?own(s.bg||'#0C6427'):TH[s.theme]||TH.green;}
 ripple(x,y,a){this.rp.unshift({x,y,t:this.tm,a:a||1});this.rp.length=Math.min(4,this.rp.length);}
 set(o){const s=this.s;if(o.product&&o.product!==s.product){this.zoom=.72;this.yaw=PR[o.product].lim>3?PR[o.product].yaw-1.15:-.6;this.ty=PR[o.product].yaw;this.vy=0;this.idle=0;this.uz=1;this.px=this.py=0;}Object.assign(s,o);if(o.tint)s.tint=hex(o.tint);if(o.tint2)s.tint2=hex(o.tint2);this.dirty=1;}
 rot(){const a=this.yaw,c=Math.cos(a),n=Math.sin(a);return[c,0,-n,0,1,0,n,0,c];}
 cam(W,H,rc){const p=PR[this.s.product],D=7,z=this.zoom*this.uz;const fp=Math.min(rc.w/(p.fw?p.fw:p.kind===1&&this.s.product==='bottle'?1.1:p.fit===1.55?2.0:2.02),rc.h/p.fit)*z,f=fp*2*D/H,ox=(rc.x+rc.w/2)/W*2-1+this.px,oy=1-(rc.y+rc.h/2)/H*2+this.py,pi=this.pitch+(p.pitch||.05),c=Math.cos(pi),s=Math.sin(pi),A=f*H/W,n=.5,fa=30;
  // vue: recul D, tangage pi, décalage optique vers la zone libre
  const V=[1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,-D,1],P=[A,0,0,0, 0,f,0,0, -ox,-oy,-(fa+n)/(fa-n),-1, 0,0,-2*fa*n/(fa-n),0],M=new Float32Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++){let v=0;for(let k=0;k<4;k++)v+=P[k*4+j]*V[i*4+k];M[i*4+j]=v;}
  return{M,ox,oy,A,f,c,s,eye:[0,D*s,D*c]};}
 off(){const p=PR[this.s.product],R=this.rot(),z=p.sc||1,x=(p.ox||0)*z;return[R[0]*x,(p.oy||0)*0+0,R[2]*x];}
 mat(pr,c){const g=this.g,u=pr.u,s=this.s,p=PR[s.product],t=this.thm();g.uniformMatrix4fv(u.VP,false,c.M);g.uniformMatrix3fv(u.R,false,this.rot());g.uniform3fv(u.O,this.off());g.uniform1f(u.Z,p.sc||1);g.uniform1f(u.FY,p.fl*(p.sc||1));g.uniform3fv(u.EYE,c.eye);g.uniform3fv(u.TINT,s.tint);g.uniform3fv(u.TINT2,s.tint2);g.uniform1f(u.DUO,p.duo||0);g.uniform4fv(u.EA,this.ext('A'));g.uniform4fv(u.EB,this.ext('B'));g.uniform2f(u.HAS,this.maps.A.on?1:0,this.maps.B.on?1:0);g.uniform2f(u.FXS,this.maps.A.fx?1:0,this.maps.B.fx?1:0);g.uniform3fv(u.BGW,this.bw);g.uniform3fv(u.BGF,this.bf);g.uniform1i(u.KIND,p.kind);g.uniform1f(u.REF,p.ref||1);const lum=s.tint[0]*.3+s.tint[1]*.6+s.tint[2]*.1;g.uniform1f(u.GAM,(p.gam||1)*(p.ref>.7?1.25-.35*Math.min(1,lum*1.6):1.1-.45*Math.min(1,lum*1.3)));g.uniform1f(u.BUMP,p.bump||0);g.uniform1f(u.RAD,p.rad||1);g.uniform1f(u.NAT,p.nat||.3);
  const o=this.tx[s.product]||{};const A=this.maps.A,B=this.maps.B;[o.f||this.white,o.k||o.f||this.white,A.t||this.none,B.t||this.none,A.x||this.none,B.x||this.none].forEach((x,i)=>{g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,x);});g.uniform1i(u.F,0);g.uniform1i(u.K,1);g.uniform1i(u.MA,2);g.uniform1i(u.MB,3);g.uniform1i(u.XA,4);g.uniform1i(u.XB,5);}
 obj(){const m=this.mesh[this.s.product],g=this.g;g.bindVertexArray(m.a);g.drawElements(g.TRIANGLES,m.n,g.UNSIGNED_SHORT,0);}
 draw(W,H,rc,out,glass){const g=this.g,s=this.s,p=PR[s.product],t=this.thm(),ok=this.need(s.product)&&this.mesh[s.product],c=this.cam(W,H,rc),u=this.pm.u;
  const A=out.main,B=out.refl;g.disable(g.BLEND);g.disable(g.CULL_FACE);
  if(ok){g.useProgram(this.pm.p);this.mat(this.pm,c);
   g.bindFramebuffer(g.FRAMEBUFFER,this.sh.f);g.viewport(0,0,256,256);g.clearColor(0,0,0,0);g.clear(g.COLOR_BUFFER_BIT);g.disable(g.DEPTH_TEST);g.enable(g.BLEND);g.blendEquation(g.MAX);g.uniform1f(u.SH,1);g.uniform1f(u.MR,0);this.obj();g.blendEquation(g.FUNC_ADD);g.disable(g.BLEND);g.uniform1f(u.SH,0);g.activeTexture(g.TEXTURE7);g.bindTexture(g.TEXTURE_2D,this.sh.t);g.generateMipmap(g.TEXTURE_2D);
   g.useProgram(this.pm.p);this.mat(this.pm,c);
   g.bindFramebuffer(g.FRAMEBUFFER,B.f);g.viewport(0,0,B.w,B.h);g.clearColor(0,0,0,0);g.enable(g.DEPTH_TEST);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);g.uniform1f(u.MR,1);g.uniform1f(u.FLIP,1);this.obj();g.uniform1f(u.MR,0);g.uniform1f(u.FLIP,0);g.activeTexture(g.TEXTURE7);g.bindTexture(g.TEXTURE_2D,B.t);g.generateMipmap(g.TEXTURE_2D);}
  g.bindFramebuffer(g.FRAMEBUFFER,A.m);g.viewport(0,0,W,H);g.clear(g.DEPTH_BUFFER_BIT);g.disable(g.DEPTH_TEST);g.useProgram(this.pb.p);const b=this.pb.u;g.uniform3fv(b.BGW,this.bw);g.uniform3fv(b.BGF,this.bf);g.uniform3fv(b.EYE,c.eye);g.uniform4f(b.CAM,c.ox,c.oy,c.A,c.f);g.uniform2f(b.PT,c.s,c.c);g.uniform1f(b.FY,p.fl*(p.sc||1));g.uniform1f(b.TM,this.tm);g.uniform1f(b.BEAM,this.bb);g.uniform1f(b.ASP,W/H);g.uniform1f(b.SHK,p.kind&&p.kind<4?.95:1.35);g.uniform1f(b.REFL,ok?t.r*(p.kind?(p.kind===4?.35:1):0):0);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,ok?this.sh.t:this.none);g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,ok?B.t:this.none);g.uniform1i(b.S,0);g.uniform1i(b.M,1);g.bindVertexArray(this.quad);g.drawArrays(g.TRIANGLES,0,3);
  if(ok){g.useProgram(this.pm.p);this.mat(this.pm,c);g.enable(g.DEPTH_TEST);g.uniform1f(u.MR,0);g.uniform1f(u.FLIP,0);this.obj();}
  g.bindFramebuffer(g.READ_FRAMEBUFFER,A.m);g.bindFramebuffer(g.DRAW_FRAMEBUFFER,A.f);g.blitFramebuffer(0,0,W,H,0,0,W,H,g.COLOR_BUFFER_BIT,g.NEAREST);
  if(glass){g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,A.t);g.generateMipmap(g.TEXTURE_2D);g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,W,H);g.disable(g.DEPTH_TEST);g.useProgram(this.pc.p);const v=this.pc.u;g.uniform1i(v.S,0);g.uniform2f(v.RES,W,H);g.uniform1f(v.DP,glass.dp);g.uniform1f(v.ON,1);const bx=glass.b.slice(0,12),F=new Float32Array(48),C=new Float32Array(24),Q=new Float32Array(16);this.rp.forEach((w,i)=>{const a=this.tm-w.t;if(a<2.4)Q.set([w.x*glass.dp,w.y*glass.dp,a,w.a],i*4);});g.uniform4fv(v.RP,Q);const D=this.dr;g.uniform4f(v.DR,D.x*glass.dp,D.y*glass.dp,D.rx*D.on*glass.dp,D.ry*D.on*glass.dp);bx.forEach((r,i)=>{F.set([r.x+r.w/2,r.y+r.h/2,r.w/2,r.h/2],i*4);C.set([Math.min(r.r,r.h/2,r.w/2),r.on===false?0:1],i*2);});g.uniform4fv(v.B,F);g.uniform2fv(v.C,C);g.uniform1i(v.NB,bx.length);g.bindVertexArray(this.quad);g.drawArrays(g.TRIANGLES,0,3);}
  this.last=c;return ok;}
 size(){const c=this.cv,dp=Math.min(this.maxDp||2,window.devicePixelRatio||1),W=Math.max(2,Math.round(c.clientWidth*dp)),H=Math.max(2,Math.round(c.clientHeight*dp));if(!this.o||this.o.W!==W||this.o.H!==H){if(this.o){this.kill(this.o.main);this.kill(this.o.refl);}c.width=W;c.height=H;this.o={W,H,main:this.fbo(W,H,true,true),refl:this.fbo(W>>1,H>>1,true,false,true)};this.dirty=1;}return dp;}
 step(dt,still){const s=this.s,p=PR[s.product],t=this.thm(),mx=(a,b,k)=>a.map((v,i)=>v+(b[i]-v)*k),k=1-Math.exp(-dt*5);const w=hex(t.w),f=hex(t.f);if(!this.bw){this.bw=w;this.bf=f;this.bb=t.b;}this.bw=mx(this.bw,w,k);this.bf=mx(this.bf,f,k);this.bb+=(t.b-this.bb)*k;this.tm+=still?0:dt;
  this.zoom+=(this.tz-this.zoom)*(1-Math.exp(-dt*6));
  if(this.held){this.idle=0;}else{this.idle+=dt;if(this.ty!==null){this.yaw+=(this.ty-this.yaw)*(1-Math.exp(-dt*3.6));if(Math.abs(this.ty-this.yaw)<.004)this.ty=null;}else{this.yaw+=this.vy*dt;this.vy*=Math.exp(-dt*2.2);if(!still&&!this.lock&&this.idle>1.2)this.yaw+=Math.cos(this.tm*.55)*.10*dt*Math.min(1,(this.idle-1.2));}this.pitch+=(.0-this.pitch)*(1-Math.exp(-dt*1.4))*(this.idle>2.5&&!this.lock?1:0);if(p.lim<3){const l=p.lim;if(Math.abs(this.yaw)>l*.75&&this.ty===null){this.ty=Math.sign(this.yaw)*l*.55;}}}
  if(this.spin&&!this.held&&p.lim>3)this.yaw+=dt*.9;}
 frame(now,still){const dt=Math.min(.12,(now-(this.pt||now))/1000);this.pt=now;const dp=this.size(),o=this.o;this.step(dt,still);const r=this.view(dp)||{x:0,y:0,w:o.W,h:o.H};return this.draw(o.W,o.H,r,o,{dp,b:this.boxes(dp)});}
 // point du dessin (face, x, y) vers l'écran, et retour par approximations successives
 project(side,x,y){const p=PR[this.s.product],c=this.last;if(!c)return null;const R=this.rot(),z=p.sc||1,O=this.off();let v,nrm,n_;if(p.kind===4){const M=this.mesh[this.s.product];if(!M)return null;const E=this.ext(side),n=48,u=Math.max(0,Math.min(n-1.001,((x-E[0])/E[2]+1)/2*(n-1))),w=Math.max(0,Math.min(n-1.001,((y-E[1])/E[3]+1)/2*(n-1))),i=Math.floor(u),j=Math.floor(w),a=u-i,b=w-j,o=((side==='B'?n*n:0)+j*n+i)*3,G=M.map,q=(c)=>((G[o+c]*(1-a)+G[o+3+c]*a)*(1-b)+(G[o+n*3+c]*(1-a)+G[o+n*3+3+c]*a)*b)/12000,d=(k,c)=>(k?(G[o+n*3+c]-G[o+c])*(1-a)+(G[o+n*3+3+c]-G[o+3+c])*a:(G[o+3+c]-G[o+c])*(1-b)+(G[o+n*3+3+c]-G[o+n*3+c])*b);v=[q(0),q(1),q(2)];const X=[d(0,0),d(0,1),d(0,2)],Y=[d(1,0),d(1,1),d(1,2)];n_=[X[1]*Y[2]-X[2]*Y[1],X[2]*Y[0]-X[0]*Y[2],X[0]*Y[1]-X[1]*Y[0]];const l=Math.hypot(...n_)||1;n_=n_.map((c)=>c/l);nrm=n_;}else if(p.kind===0){const s=side==='B'?-1:1;v=[s*x,y,this.zat(side==='B'?1:0,s*x,y)];nrm=[0,0,s];}else if(p.kind===1){const a=x/p.rad;v=[Math.sin(a)*p.rad,y,Math.cos(a)*p.rad];nrm=[Math.sin(a),0,Math.cos(a)];}else if(p.kind===2){v=side==='B'?[x,y,.602]:[x,.307,-y];nrm=side==='B'?[0,0,1]:[0,1,0];}else{const s=side==='B'?-1:1;v=[s*x,y,s*.087];nrm=[0,0,s];}
  const w=[(R[0]*v[0]+R[6]*v[2])*z+O[0],v[1]*z+O[1],(R[2]*v[0]+R[8]*v[2])*z+O[2]],m=c.M,W=m[3]*w[0]+m[7]*w[1]+m[11]*w[2]+m[15],nw=[R[0]*nrm[0]+R[6]*nrm[2],nrm[1],R[2]*nrm[0]+R[8]*nrm[2]],e=[c.eye[0]-w[0],c.eye[1]-w[1],c.eye[2]-w[2]],l=Math.hypot(...e);return[(m[0]*w[0]+m[4]*w[1]+m[8]*w[2]+m[12])/W,(m[1]*w[0]+m[5]*w[1]+m[9]*w[2]+m[13])/W,(nw[0]*e[0]+nw[1]*e[1]+nw[2]*e[2])/l];}
 unproject(side,sx,sy,q){let x=q[0],y=q[1];const h=.004;for(let i=0;i<9;i++){const a=this.project(side,x,y),b=this.project(side,x+h,y),c=this.project(side,x,y+h);if(!a)return null;const A=(b[0]-a[0])/h,B=(c[0]-a[0])/h,C=(b[1]-a[1])/h,D=(c[1]-a[1])/h,d=A*D-B*C;if(Math.abs(d)<1e-5)return null;const ex=sx-a[0],ey=sy-a[1];let dx=(D*ex-B*ey)/d,dy=(A*ey-C*ex)/d;const m=Math.hypot(dx,dy);if(m>.35){dx*=.35/m;dy*=.35/m;}x+=dx;y+=dy;if(m<1e-4)break;}return[x,y];}
 shot(n,yaw,nh,bx){const g=this.g,H=nh||n,o={main:this.fbo(n,H,true,true),refl:this.fbo(n>>1,H>>1,true,false,true)},z=this.zoom,u=this.uz,X=this.px,Y=this.py,L=this.last;this.zoom=1;this.uz=1;this.px=this.py=0;const y=this.yaw;if(yaw!==undefined)this.yaw=yaw;this.draw(n,H,bx?{x:n*bx[0],y:H*bx[1],w:n*bx[2],h:H*bx[3]}:{x:n*.07,y:H*.07,w:n*.86,h:H*.82},o,null);this.zoom=z;this.uz=u;this.px=X;this.py=Y;this.yaw=y;this.last=L;const a=new Uint8Array(n*H*4);g.bindFramebuffer(g.FRAMEBUFFER,o.main.f);g.readPixels(0,0,n,H,g.RGBA,g.UNSIGNED_BYTE,a);this.kill(o.main);this.kill(o.refl);const c=document.createElement('canvas');c.width=n;c.height=H;const x=c.getContext('2d'),d=x.createImageData(n,H);for(let i=0;i<H;i++)d.data.set(a.subarray((H-1-i)*n*4,(H-i)*n*4),i*n*4);x.putImageData(d,0,0);return c;}
}
export { Studio, PR, hex, own, TH };
