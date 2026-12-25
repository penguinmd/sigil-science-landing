/*
 * SigilSeal: draws the dials.
 *
 * Everything on a dial (a patient, a tick, a groove, the red hand) is a "mark":
 * a rounded bar on a strip. A strip has a length and a bend. Bend it through 300
 * degrees and it is the seal; bend it through 0 and it is the board. The same
 * marks are in both, so the unrolling is geometry, not a cross-fade.
 *
 * Marks are shaded analytically from their own outline (no height map), which
 * keeps the edges sharp at any size and the cost low enough for phones.
 *
 * Units are CSS pixels. Inside the shaders y points up.
 */
(function (root) {
  'use strict';

  var FLOATS = 16;            // per mark

  var COMMON = [
    '#version 300 es',
    'precision highp float;',
    'precision highp int;',     // the two stages default to different ones
    'uniform vec2 uView;',
    'uniform float uDpr;',
    'uniform vec3 uLamp;',     // position, y up, z above the surface
    'uniform float uReach;',   // how far its light carries
    'uniform float uDay;',     // 0 lamp only, 1 all the lights on
    'float sinc(float x){return abs(x)<1e-3?1.-x*x/6.:sin(x)/x;}',
    'vec3 lin(vec3 c){return pow(c,vec3(2.2));}',
    'vec3 srgb(vec3 c){return pow(max(c,0.),vec3(1./2.2));}',
    // Lamp-lit enamel would clip to flat white; roll the highlights off instead.
    'vec3 film(vec3 c){return mix(1.-exp(-c*1.12),c,uDay);}',
    'float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}'
  ].join('\n');

  /* ---------- the ground ---------- */

  var GROUND_VS = COMMON + '\nin vec2 aPos;void main(){gl_Position=vec4(aPos,0.,1.);}';

  var GROUND_FS = COMMON + [
    '',
    'uniform vec2 uCentre;',      // centre of the turning, y up
    'uniform float uRadius;',     // huge when the strip is flat
    'uniform vec4 uRose;',        // x,y centre, radius, strength
    'uniform float uBreath;',     // 0..1, depth of the current breath
    'uniform float uSecond;',     // 0..1 round the minute
    'uniform vec3 uDark;uniform vec3 uPale;',
    'out vec4 o;',
    'float noise1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);',
    '  return mix(hash(vec2(i,7.)),hash(vec2(i+1.,7.)),f);}',

    // One breath on a capnograph: flat, a sharp upstroke, a long plateau, a sharp fall.
    'float breathWave(float x){x=fract(x);',
    '  float up=smoothstep(.30,.42,x),down=1.-smoothstep(.86,.95,x);',
    '  return up*down*(.86+.14*smoothstep(.42,.86,x));}',

    'void main(){',
    '  vec2 p=vec2(gl_FragCoord.x,gl_FragCoord.y-uView.y*uDpr)/uDpr;',
    '  vec2 c=p-uCentre;',
    '  float r=length(c);vec2 R=c/max(r,1e-3);vec2 T=vec2(-R.y,R.x);',
    '  float n=(dot(c,c)-uRadius*uRadius)/(r+uRadius);',

    // Lights come up through drape green; a straight mix would go grey on the way.
    '  vec3 drape=vec3(.115,.400,.335);',
    '  vec3 base=mix(mix(lin(uDark),drape,uDay),mix(drape,lin(uPale),uDay),uDay);',
    '  vec3 L=uLamp-vec3(p,0.);float dist=length(L);L/=dist;',
    '  vec3 H=normalize(L+vec3(0.,0.,1.));',
    '  float fall=1./(1.+pow(dist/uReach,2.4));',

    // Lathe-turned finish: grooves run round the centre, so the glint fans out from it.
    '  float ht=dot(H.xy,T),hb=dot(H.xy,R);',
    '  float grain=.72+.36*noise1(n*1.7)+.22*noise1(n*.31+9.);',
    '  float fan=exp(-(ht*ht/.028+hb*hb/.62)/(H.z*H.z))*grain;',

    '  float amb=mix(.42,.80,uDay);',
    '  float key=mix(1.75,.34,uDay)*fall*(.35+.65*L.z);',
    '  vec3 col=base*(amb+key);',
    '  vec3 sheen=mix(vec3(.035,.20,.17),vec3(.16,.19,.18),uDay);',
    '  col+=sheen*fan*fall*mix(1.0,.55,uDay);',
    '  col*=1.+(noise1(n*2.3+3.)-.5)*mix(.055,.018,uDay);',

    // The rosette. Twelve breaths to the turn, so one lap is one minute.
    '  if(uRose.w>.003){',
    '    vec2 g=p-uRose.xy;float px=length(g);float gr=px/uRose.z;',
    '    if(gr<1.03){',
    '      float a=atan(g.x,g.y)/6.2831853;',
    '      float w=breathWave(a*12.+gr*.85+.36);',
    '      float amp=(.034+.040*uBreath)*smoothstep(.12,.9,gr);',
    '      float rings=max(8.,uRose.z/7.5);',
    '      float f=(gr-amp*w)*rings;',
    '      float fw=max(fwidth(f),1e-4);',
    '      vec2 out_=g/max(px,1e-3);',
    '      float side=dot(out_,normalize(uLamp.xy-uRose.xy+1e-3));',
    '      float ds=(fract(f-.5)-.5)/fw*(side<0.?-1.:1.);',
    '      float thin=smoothstep(.62,.30,fw);',            // the steep upstrokes would clot
    '      float hi=(1.-smoothstep(.25,1.05,abs(ds)))*thin;',
    '      float lo=(1.-smoothstep(.25,1.35,abs(ds-1.25)))*thin;',
    '      float rim=smoothstep(1.,.985,gr-amp*w)*smoothstep(.10,.16,gr);',
    '      float lap=fract(a-uSecond+1.);',
    '      float sweep=exp(-pow(min(lap,1.-lap)*12.,2.)*1.3);',
    '      float facing=.45+.55*abs(side);',
    '      vec3 bright=mix(vec3(.34,.70,.62),vec3(1.),uDay)*(facing+.9*sweep)*(.55+.75*fall);',
    '      col=mix(col,col*mix(.42,.80,uDay),lo*rim*uRose.w*.75);',
    '      col=mix(col,bright,hi*rim*uRose.w*(.40+.45*sweep));',
    '    }',
    '  }',

    '  col=srgb(film(col));',
    '  col+=(hash(gl_FragCoord.xy)-.5)/255.*1.6;',   // stops the gradients banding
    '  o=vec4(col,1.);',
    '}'
  ].join('\n');

  /* ---------- the marks ---------- */

  var MARK_VS = COMMON + [
    '',
    'layout(location=0) in vec2 aCorner;',
    'layout(location=1) in vec4 aGeo;',    // s0, s1, lane position, half width (in lanes)
    'layout(location=2) in vec4 aCol;',    // rgb, gloss
    'layout(location=3) in vec4 aRel;',    // height, corner radius, order 0..1, kind
    'layout(location=4) in vec4 aDyn;',    // lift, alpha, alarm, rim
    'uniform vec2 uAnchor;uniform float uLen,uBend,uRot,uLane;',
    'uniform float uAlpha,uRise,uScaleZ;',
    'uniform int uPass;',                  // 0 body, 1 cast shadow, 2 contact shadow
    'out vec2 vQ;out vec2 vHalf;out vec2 vT;out vec2 vB;out vec2 vP;',
    'flat out vec4 vCol;flat out vec4 vRel;flat out vec4 vDyn;flat out float vBlur;',
    'void main(){',
    '  float rise=clamp((uRise*1.35-aRel.z)/.35,0.,1.);rise=rise*rise*(3.-2.*rise);',
    '  float z=(aRel.x+aDyn.x)*uScaleZ*rise;',
    '  float blur=uPass==1?1.2+z*.85:(uPass==2?2.6:0.);',
    '  float pad=1.5+blur*2.2;',
    '  float half_=aGeo.w*uLane*mix(.55,1.,rise);',
    '  float n0=aGeo.z*uLane;',
    '  float nv=n0+aCorner.y*(half_+pad);',
    '  float scale0=max(uLen+n0*uBend,1.);',
    '  float ds=pad/scale0;',
    '  float s=mix(aGeo.x-ds,aGeo.y+ds,aCorner.x);',
    '  float f=s*uBend,h=.5*f,sh=sinc(h);',
    '  vec2 q=vec2(uLen*s*sinc(f)+nv*sin(f),-uLen*s*h*sh*sh+nv*cos(f));',
    '  vec2 T=vec2(cos(f),-sin(f)),B=vec2(sin(f),cos(f));',
    '  float cr=cos(uRot),sr=sin(uRot);mat2 M=mat2(cr,-sr,sr,cr);',
    '  q=M*q;T=M*T;B=M*B;',
    '  vec2 P=q+vec2(uAnchor.x,-uAnchor.y);',
    '  if(uPass==1){vec2 away=(P-uLamp.xy)/max(uLamp.z,60.);',
    '    float m=length(away);away*=min(1.,1.5/max(m,1e-3));P+=away*z;}',
    '  float mid=.5*(aGeo.x+aGeo.y);',
    '  float scale=max(uLen+nv*uBend,1.);',
    '  vQ=vec2((s-mid)*scale,aCorner.y*(half_+pad));',
    '  vHalf=vec2(.5*(aGeo.y-aGeo.x)*scale,half_);',
    '  vT=T;vB=B;vP=P;vCol=aCol;vRel=vec4(z,aRel.yzw);vDyn=vec4(aDyn.x,aDyn.y*uAlpha*rise,aDyn.zw);vBlur=blur;',
    '  gl_Position=vec4(P.x/uView.x*2.-1.,P.y/uView.y*2.+1.,0.,1.);',
    '}'
  ].join('\n');

  var MARK_FS = COMMON + [
    '',
    'uniform int uPass;uniform float uShade;',
    'uniform vec3 uAlarm;',
    'in vec2 vQ;in vec2 vHalf;in vec2 vT;in vec2 vB;in vec2 vP;',
    'flat in vec4 vCol;flat in vec4 vRel;flat in vec4 vDyn;flat in float vBlur;',
    'out vec4 o;',

    'float box(vec2 q,vec2 b,float r,out vec2 g){',
    '  r=min(r,min(b.x,b.y));vec2 w=abs(q)-(b-r);vec2 s=vec2(q.x<0.?-1.:1.,q.y<0.?-1.:1.);',
    '  float m=max(w.x,w.y);',
    '  if(m>0.){vec2 e=max(w,0.);float l=length(e);g=s*e/max(l,1e-5);return l-r;}',
    '  g=s*(w.x>w.y?vec2(1.,0.):vec2(0.,1.));return m-r;}',

    // What a polished edge sees: a dim room, a bright ceiling, two lamp heads.
    'float room(vec3 R){',
    '  float up=smoothstep(-.6,.9,R.y);',
    '  float a=smoothstep(.10,.0,abs(R.x*.8+R.y*.6-.52));',
    '  float b=smoothstep(.16,.0,abs(R.x*-.55+R.y*.83-.18));',
    '  return .18+.50*up+.75*a+.40*b;}',

    'void main(){',
    '  vec2 g;float d=box(vQ,vHalf,vRel.y,g);',
    '  float a=vDyn.y;',
    '  if(uPass==1){float k=vBlur;o=vec4(0.,0.,0.,a*uShade*(1.-smoothstep(-k,k*1.25,d)));return;}',
    '  if(uPass==2){o=vec4(0.,0.,0.,a*uShade*.55*(1.-smoothstep(-1.,vBlur*1.7,d)));return;}',

    '  float cov=clamp(.5-d*uDpr,0.,1.);if(cov<=0.)discard;',
    '  vec3 base=lin(vCol.rgb);float gloss=vCol.a;int kind=int(vRel.w+.5);',

    // kind 2: printed on the dial, no relief.
    '  if(kind==2){o=vec4(srgb(base),cov*a);return;}',

    '  vec2 G=normalize(vT*g.x+vB*g.y+1e-6);',
    '  vec3 L=uLamp-vec3(vP,vRel.x);float dist=length(L);L/=dist;',
    '  float fall=1./(1.+pow(dist/uReach,2.4));',
    '  float amb=mix(.42,.80,uDay),key=mix(2.15,.34,uDay)*fall;',

    // kind 1: a groove cut into the ground. Its far wall catches the lamp.
    '  if(kind==1){',
    '    float wall=smoothstep(-2.6,-.3,d);',
    '    vec3 N=normalize(vec3(-G*1.1*wall,1.));',
    '    float lam=max(dot(N,L),0.);',
    '    vec3 col=base*(amb+key*(.35+.65*lam));',
    '    col+=vec3(.30,.46,.42)*wall*pow(max(dot(N,normalize(L+vec3(0.,0.,1.))),0.),18.)*fall*mix(.5,.35,uDay);',
    '    col*=mix(1.,mix(.62,.86,uDay),smoothstep(-7.,0.,d)*step(0.,dot(G,L.xy)));',
    '    o=vec4(srgb(film(col)),cov*a);return;}',

    // kind 0: enamel in a polished metal rim.
    '  float rimW=vDyn.w;',
    '  float edge=smoothstep(-rimW-.7,-rimW+.3,d);',
    '  float roll=smoothstep(-rimW,0.,d);',
    '  vec3 N=normalize(vec3(G*(.55+1.0*roll)*edge,1.));',
    '  vec3 V=vec3(0.,0.,1.),H=normalize(L+V);',
    '  float lam=max(dot(N,L),0.);',

    '  vec3 enamel=base*(amb+key*(.35+.65*lam));',
    '  float lamp=pow(max(dot(vec3(0.,0.,1.),H),0.),mix(18.,70.,gloss));',
    '  enamel+=vec3(.9,1.,.97)*lamp*fall*mix(.16,.025,uDay)*(.4+gloss);',
    '  enamel*=1.-.10*smoothstep(-rimW-5.,-rimW,d);',            // enamel dips where it meets the rim

    '  float env=room(reflect(-V,N));',
    '  float glint=pow(max(dot(N,H),0.),46.);',
    '  vec3 steel=mix(vec3(.50,.62,.60),vec3(.74,.80,.79),uDay);',
    '  vec3 rim=steel*(env*mix(.42,.86,uDay)+env*key*.42)+vec3(1.)*glint*fall*mix(2.0,.9,uDay);',
    '  rim=mix(rim,mix(rim,base*2.2,.35),1.-uDay);',
    '  if(kind==3)rim=base*(amb+key*.9)*(.62+.55*lam)+vec3(.35)*glint*fall;',   // a hand too thin for a rim stays red

    '  vec3 col=mix(enamel,rim,edge);',
    '  col=mix(col,lin(uAlarm)*(amb+key*.5+.35),vDyn.z*edge);',
    '  o=vec4(srgb(film(col)),cov*a);',
    '}'
  ].join('\n');

  /* ---------- plumbing ---------- */

  function compile(gl, vs, fs) {
    var program = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (pair) {
      var shader = gl.createShader(pair[0]);
      gl.shaderSource(shader, pair[1]);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error('Seal shader: ' + gl.getShaderInfoLog(shader));
      }
      gl.attachShader(program, shader);
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error('Seal program: ' + gl.getProgramInfoLog(program));
    }
    var uniforms = {};
    var count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < count; i++) {
      var name = gl.getActiveUniform(program, i).name;
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program: program, u: uniforms };
  }

  /* A mark:
   *   s0, s1   ends along the strip, -0.5..0.5
   *   lane     position across the strip, in lanes from its middle
   *   half     half its width, in lanes
   *   color    [r,g,b] 0..1 sRGB
   *   kind     0 enamel, 1 groove, 2 printed, 3 lacquer (enamel with no metal rim)
   */
  function Marks(gl, capacity, segments) {
    this.gl = gl;
    this.segments = segments;
    this.vertices = (segments + 1) * 2;
    this.data = new Float32Array(capacity * FLOATS);
    this.count = 0;
    this.capacity = capacity;
  }

  /* Make the GPU side. Runs again if the browser takes the context away and gives it back. */
  Marks.prototype.attach = function (corners) {
    var gl = this.gl;
    this.buffer = gl.createBuffer();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
    for (var i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
  };

  Marks.prototype.set = function (list) {
    var d = this.data;
    var n = Math.min(list.length, this.capacity);
    for (var i = 0; i < n; i++) {
      var m = list[i];
      var o = i * FLOATS;
      d[o] = m.s0; d[o + 1] = m.s1; d[o + 2] = m.lane; d[o + 3] = m.half;
      d[o + 4] = m.color[0]; d[o + 5] = m.color[1]; d[o + 6] = m.color[2];
      d[o + 7] = m.gloss == null ? 0.5 : m.gloss;
      d[o + 8] = m.height || 0; d[o + 9] = m.corner == null ? 3 : m.corner;
      d[o + 10] = m.order || 0; d[o + 11] = m.kind || 0;
      d[o + 12] = m.lift || 0; d[o + 13] = m.alpha == null ? 1 : m.alpha;
      d[o + 14] = m.alarm || 0; d[o + 15] = m.rim == null ? 1.6 : m.rim;
    }
    this.count = n;
    this.list = list;
    var gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.subarray(0, n * FLOATS));
  };

  function create(canvas) {
    var gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false
    });
    if (!gl) return null;

    var ground, mark, quadVao, meshes, all = [];
    var width = 1, height = 1, dpr = 1;

    function mesh(segments) {
      if (meshes[segments]) return meshes[segments];
      var strip = new Float32Array((segments + 1) * 4), buffer = meshes[segments] = gl.createBuffer();
      for (var i = 0; i <= segments; i++) strip.set([i / segments, -1, i / segments, 1], i * 4);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, strip, gl.STATIC_DRAW);
      return buffer;
    }
    function attach(marks) { marks.attach(mesh(marks.segments)); }
    function build() {
      ground = compile(gl, GROUND_VS, GROUND_FS);
      mark = compile(gl, MARK_VS, MARK_FS);
      quadVao = gl.createVertexArray();
      gl.bindVertexArray(quadVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var at = gl.getAttribLocation(ground.program, 'aPos');
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      meshes = {};
      all.forEach(attach);
    }

    try { build(); } catch (error) {
      if (root.console) root.console.warn(String(error));
      return null;
    }
    canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
    canvas.addEventListener('webglcontextrestored', build);

    function common(p, s) {
      gl.uniform2f(p.u.uView, width, height);
      gl.uniform1f(p.u.uDpr, dpr);
      gl.uniform3f(p.u.uLamp, s.lamp.x, -s.lamp.y, s.lamp.z);
      gl.uniform1f(p.u.uReach, s.lamp.reach);
      gl.uniform1f(p.u.uDay, s.day);
    }

    return {
      gl: gl,

      /* `segments` is how many quads bend along each mark: 1 for a tick, a few
       * hundred for a groove that runs right round the dial. */
      marks: function (capacity, segments) {
        var marks = new Marks(gl, capacity, segments);
        attach(marks);
        all.push(marks);
        return marks;
      },

      resize: function (w, h, ratio) {
        var pw = Math.round(w * ratio), ph = Math.round(h * ratio);
        width = w; height = h; dpr = ratio;
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw; canvas.height = ph;
        }
      },

      /* scene: { lamp, day, centre, radius, rose, breath, second, dark, pale, alarm, layers }
       * layer: { marks, anchor, len, bend, rot, lane, alpha, rise, z, shadow } */
      draw: function (scene) {
        if (gl.isContextLost()) return;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.disable(gl.BLEND);
        gl.useProgram(ground.program);
        common(ground, scene);
        gl.uniform2f(ground.u.uCentre, scene.centre.x, -scene.centre.y);
        gl.uniform1f(ground.u.uRadius, scene.radius);
        gl.uniform4f(ground.u.uRose, scene.rose.x, -scene.rose.y, Math.max(scene.rose.r, 1), scene.rose.a);
        gl.uniform1f(ground.u.uBreath, scene.breath);
        gl.uniform1f(ground.u.uSecond, scene.second);
        gl.uniform3fv(ground.u.uDark, scene.dark);
        gl.uniform3fv(ground.u.uPale, scene.pale);
        gl.bindVertexArray(quadVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.enable(gl.BLEND);
        gl.useProgram(mark.program);
        common(mark, scene);
        gl.uniform3fv(mark.u.uAlarm, scene.alarm);

        for (var i = 0; i < scene.layers.length; i++) {
          var layer = scene.layers[i];
          if (!layer.marks.count || layer.alpha <= 0.002) continue;
          gl.uniform2f(mark.u.uAnchor, layer.anchor.x, layer.anchor.y);
          gl.uniform1f(mark.u.uLen, layer.len);
          gl.uniform1f(mark.u.uBend, layer.bend);
          gl.uniform1f(mark.u.uRot, layer.rot || 0);
          gl.uniform1f(mark.u.uLane, layer.lane);
          gl.uniform1f(mark.u.uAlpha, layer.alpha);
          gl.uniform1f(mark.u.uRise, layer.rise == null ? 1 : layer.rise);
          gl.uniform1f(mark.u.uScaleZ, layer.z == null ? 1 : layer.z);
          gl.bindVertexArray(layer.marks.vao);
          if (layer.shadow) {
            gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
            gl.uniform1f(mark.u.uShade, layer.shadow);
            gl.uniform1i(mark.u.uPass, 2);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, layer.marks.vertices, layer.marks.count);
            gl.uniform1i(mark.u.uPass, 1);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, layer.marks.vertices, layer.marks.count);
          }
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.uniform1i(mark.u.uPass, 0);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, layer.marks.vertices, layer.marks.count);
        }
        gl.bindVertexArray(null);
      }
    };
  }

  /* The same bend as the vertex shader, for text and hit areas. Returns page
   * coordinates (y down) and the direction of travel along the strip. */
  function place(strip, s, across) {
    var f = s * strip.bend, h = f / 2;
    var sf = Math.abs(f) < 1e-3 ? 1 - f * f / 6 : Math.sin(f) / f;
    var sh = Math.abs(h) < 1e-3 ? 1 - h * h / 6 : Math.sin(h) / h;
    var x = strip.len * s * sf + across * Math.sin(f);
    var y = -strip.len * s * h * sh * sh + across * Math.cos(f);
    var c = Math.cos(strip.rot || 0), k = Math.sin(strip.rot || 0);
    return {
      x: strip.anchor.x + c * x + k * y,
      y: strip.anchor.y - (-k * x + c * y),
      angle: f + (strip.rot || 0)
    };
  }

  root.SigilSeal = { create: create, place: place };
})(typeof window !== 'undefined' ? window : globalThis);
