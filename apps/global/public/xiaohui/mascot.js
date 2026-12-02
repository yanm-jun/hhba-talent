/* HHBA 小汇 — texture rig. The source PNG keeps its original pixels and alpha. */
(function (global) {
  'use strict';

  const VERTEX_SHADER = `
    attribute vec2 aPixel;
    uniform vec4 uBody;  // breath, jump, squash, whole-body turn
    uniform vec2 uTravel; // horizontal position, scale around the floor
    uniform vec4 uHead;  // tilt, nod, left ear, right ear
    uniform float uScarf;
    uniform mediump int uPart;
    uniform vec2 uPivot;
    uniform vec3 uPartPose; // x, y, rotation
    uniform float uFootContact;
    varying vec2 vPixel;

    vec2 rotate(vec2 p, vec2 origin, float theta) {
      vec2 d = p - origin;
      float c = cos(theta), s = sin(theta);
      return origin + vec2(c * d.x - s * d.y, s * d.x + c * d.y);
    }

    void main() {
      vec2 source = aPixel;
      vec2 p = source;
      float head = 1.0 - smoothstep(592.0, 718.0, source.y);
      float left = (1.0 - smoothstep(172.0, 360.0, source.x));
      float right = smoothstep(894.0, 1082.0, source.x);
      float earLength = smoothstep(218.0, 621.0, source.y) * (1.0 - smoothstep(698.0, 823.0, source.y));
      p += vec2(-278.0, -87.0) * left * uHead.z * earLength;
      p += vec2(-278.0, 84.0) * right * uHead.w * earLength;
      float scarf = smoothstep(734.0, 865.0, source.x) * smoothstep(666.0, 869.0, source.y)
                    * (1.0 - smoothstep(944.0, 1015.0, source.y))
                    * (1.0 - smoothstep(1005.0, 1090.0, source.x));
      if (uPart == 0 || uPart == 5) {
        p = rotate(p, vec2(772.0, 679.0), uScarf * scarf);
        float headOrEar = max(head, max(left, right) * earLength * .7);
        p = rotate(p, vec2(627.0, 635.0), uHead.x * headOrEar);
        p.y += uHead.y * headOrEar;
      } else {
        p = rotate(source, uPivot, uPartPose.z) + uPartPose.xy;
        if (uPart == 3 || uPart == 4) {
          float floorY = 1210.0 + uPartPose.y;
          p.y = floorY + (p.y - floorY) * (1.0 - .125 * uFootContact);
          p.x += (source.x - uPivot.x) * .029 * uFootContact;
        }
      }
      float chestOffset = (source.y - 784.0) / 319.0;
      float chest = exp(-chestOffset * chestOffset);
      p.x += (p.x - 627.0) * (uBody.x * (0.0045 + 0.0085 * chest) + uBody.z * 0.20);
      p.y = 1210.0 + (p.y - 1210.0) * (1.0 + 0.0082 * uBody.x - uBody.z);
      p = rotate(p, vec2(627.0, 1190.0), uBody.w);
      vec2 ground = vec2(627.0, 1210.0);
      p = ground + (p - ground) * uTravel.y + vec2(uTravel.x, -uBody.y);
      vPixel = source;
      gl_Position = vec4((p.x - 627.0) / 716.0, (594.0 - p.y) / 716.0, 0.0, 1.0);
    }
  `;

  const FRAGMENT_SHADER = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D uImage;
    uniform sampler2D uCuts;
    uniform sampler2D uForms;
    uniform mediump int uPart;
    uniform vec4 uMoves;
    uniform vec4 uEyes; // gaze x, gaze y, openness, happy curve
    uniform float uBlush;
    varying vec2 vPixel;

    vec4 photo(vec2 p) { return texture2D(uImage, p / 1254.0); }

    float isBlue(vec4 color) { return smoothstep(.044, .13, (color.b - color.r) / max(.01, color.a)); }

    float scarfCoverage(vec2 p, vec4 color) {
      float area = smoothstep(760.0, 795.0, p.x) * (1.0 - smoothstep(1030.0, 1055.0, p.x))
        * smoothstep(701.0, 720.0, p.y) * (1.0 - smoothstep(928.0, 941.0, p.y));
      vec2 badge = p - vec2(925.0, 751.0);
      vec2 aligned = vec2(badge.x * .955 - badge.y * .296, badge.x * .296 + badge.y * .955);
      float letters = (1.0 - smoothstep(61.0, 65.0, abs(aligned.x)))
        * (1.0 - smoothstep(17.0, 20.0, abs(aligned.y)));
      return area * max(isBlue(color), letters);
    }

    vec4 cutParts(vec2 p, vec4 color, vec2 maskUV) {
      vec4 cuts = texture2D(uCuts, maskUV);
      float fabric = scarfCoverage(p, color);
      cuts.a *= 1.0 - fabric;
      cuts.r *= (1.0 - cuts.b) * (1.0 - isBlue(color) * (1.0 - smoothstep(743.0, 759.0, p.y)));
      cuts.g *= (1.0 - cuts.a) * (1.0 - fabric);
      return cuts;
    }

    vec4 torsoFur(vec2 p, float edge) {
      float leftSide = p.x < 627.0 ? 1.0 : 0.0;
      float upper = 1.0 - smoothstep(944.0, 1011.0, p.y);
      float lowerSample = leftSide > .5 ? 537.0 + p.x * .093 : 653.0 + (p.x - 730.0) * .11;
      float upperSample = leftSide > .5 ? 439.0 + (p.x - 310.0) * .49 : 493.0 - (p.x - 873.0) * .44;
      float lowerY = min(1173.0, max(p.y, 1012.0) + 1.8 * sin(p.x*.057));
      float upperY = clamp(p.y + 2.8 * sin(p.x * .058), 767.0, 916.0);
      vec4 fur = mix(photo(vec2(lowerSample, lowerY)),
        photo(vec2(clamp(upperSample, 429.0, 508.0), upperY)), upper);
      float sideShade = leftSide > .5 ? smoothstep(318.0, 449.0, p.x) : (1.0 - smoothstep(850.0, 981.0, p.x));
      fur.rgb *= mix(.91, 1.0, sideShade);
      return vec4(fur.rgb, 1.0) * edge;
    }

    vec3 handFur(vec2 p, bool leftHand) {
      if (leftHand) {
        float lower = smoothstep(839.0, 936.0, p.y);
        vec3 fur = photo(vec2(275.0 + (p.x - 285.0) * .63, 825.0 + (p.y - 830.0) * .51)).rgb;
        return fur * mix(1.0, .94, lower);
      }
      float sampledX = 1051.0 + (p.x - 963.0) * .16;
      float sampledY = 840.0 + (p.y - 831.0) * .34;
      vec3 fur = photo(vec2(clamp(sampledX, 1042.0, 1065.0), clamp(sampledY, 803.0, 881.0))).rgb;
      return fur * mix(.93, 1.0, smoothstep(924.0, 1050.0, p.x));
    }

    vec2 eye(vec2 pixel, vec2 center) {
      vec2 d = pixel - center;
      float moveMask = 1.0 - smoothstep(48.0, 77.0, length(d * vec2(1.0, 0.94)));
      d -= uEyes.xy * moveMask;
      float widthMask = 1.0 - smoothstep(44.0, 66.0, abs(d.x));
      float yMask = 1.0 - smoothstep(42.0, 70.0, abs(d.y));
      float eyeOffset = d.x / 46.0;
      float lowerCurve = (0.65 - min(1.0, eyeOffset * eyeOffset)) * uEyes.w * 8.0;
      d.y += lowerCurve * widthMask * yMask;
      float height = mix(2.5, 49.0, uEyes.z);
      float distanceY = abs(d.y);
      float mapped = distanceY < height ? distanceY * 49.0 / height
        : 49.0 + (distanceY - height) * 23.0 / (72.0 - height);
      if (distanceY < 72.0) d.y = mix(d.y, sign(d.y) * mapped, widthMask);
      return center + d;
    }

    void main() {
      vec2 p = vPixel;
      if (uPart != 0 || (p.y > 704.0 && dot(uMoves, vec4(1.0)) > 0.0)) {
        vec4 original = photo(p);
        vec2 maskUV = vec2(p.x / 1254.0, (p.y - 704.0) / 550.0);
        vec4 cuts = cutParts(p, original, maskUV);
        if (uPart == 5) { gl_FragColor = original * scarfCoverage(p, original); return; }
        if (uPart == 3) { gl_FragColor = original * cuts.b * max(uMoves.z, max(uMoves.x, uMoves.y)); return; }
        if (uPart == 4) { gl_FragColor = original * cuts.a * max(uMoves.w, max(uMoves.x, uMoves.y)); return; }
        vec4 forms = texture2D(uForms, maskUV);
        if (uPart == 1 || uPart == 2) {
          bool leftHand = uPart == 1;
          float visible = leftHand ? cuts.r : cuts.g;
          if (!leftHand) {
            float scarfEdge = 994.0 + 37.0 * smoothstep(753.0, 848.0, p.y)
              - 87.0 * smoothstep(854.0, 929.0, p.y);
            visible *= smoothstep(scarfEdge + 8.0, scarfEdge + 33.0, p.x);
          }
          float contour = leftHand ? forms.g : forms.b;
          float coverage = contour * (leftHand ? uMoves.x : uMoves.y);
          vec3 photographed = original.rgb / max(original.a, .01);
          vec3 fur = mix(handFur(p, leftHand), photographed, visible * smoothstep(.55, .96, original.a));
          gl_FragColor = vec4(fur, 1.0) * coverage;
          return;
        }
        float replaceLeft = forms.a * (1.0 - cuts.b) * (1.0 - isBlue(original) * (1.0 - smoothstep(744.0, 762.0, p.y)));
        float removed = max(max(replaceLeft * uMoves.x, cuts.g * uMoves.y), max(cuts.b * uMoves.z, cuts.a * uMoves.w));
        gl_FragColor = removed > .001 ? mix(original, torsoFur(p, forms.r), removed) : original;
        return;
      }
      if (p.y > 305.0 && p.y < 480.0) {
        if (p.x > 412.0 && p.x < 577.0) p = eye(p, vec2(494.0, 394.0));
        if (p.x > 686.0 && p.x < 850.0) p = eye(p, vec2(768.0, 394.0));
      }
      vec4 color = texture2D(uImage, p / 1254.0);
      if (uBlush > 0.0 && p.y > 404.0 && p.y < 557.0) {
        float cheek = min(length((p - vec2(416.0, 479.0)) / vec2(72.0, 56.0)),
                          length((p - vec2(846.0, 477.0)) / vec2(72.0, 56.0)));
        color.rgb = mix(color.rgb, vec3(1.0, 0.49, 0.42) * color.a,
          (1.0 - smoothstep(0.08, 1.0, cheek)) * uBlush * 0.22);
      }
      gl_FragColor = color;
    }
  `;

  const TAU = Math.PI * 2;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const ease = (value) => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  };

  // Contours authored against the 1254 px source. The feet sit in front of the hands.
  const visibleLimbs = [
    'M 138 779 C 187 740 238 713 299 721 C 348 720 393 725 416 750 C 435 771 420 856 390 886 C 369 908 349 904 320 915 C 282 928 251 940 219 946 L 137 956 Z',
    'M 983 719 C 1040 716 1081 747 1126 776 L 1126 950 L 1047 950 C 1001 945 970 928 938 913 C 908 896 895 860 901 821 C 931 762 953 727 983 719 Z',
    'M 349 908 C 423 906 470 963 501 1026 C 521 1069 548 1124 535 1155 C 520 1180 471 1209 423 1233 L 139 1238 L 142 1007 C 188 979 230 949 269 934 C 293 923 315 910 349 908 Z',
    'M 871 915 C 934 910 977 930 1023 964 L 1126 998 L 1127 1246 L 756 1246 C 741 1213 711 1174 699 1153 C 682 1120 700 1067 721 1030 C 755 961 808 922 871 915 Z',
  ];
  const hiddenForms = [
    'M 351 748 C 425 715 803 706 922 744 C 964 777 973 865 960 960 C 948 1115 917 1167 779 1181 C 706 1185 658 1179 626 1180 C 517 1185 439 1182 377 1154 C 316 1127 303 1053 303 971 C 299 865 301 794 351 748 Z',
    'M 296 724 C 336 718 382 723 408 746 C 431 767 426 807 411 844 C 401 870 380 904 345 922 C 298 946 251 932 219 914 C 194 899 183 872 187 840 C 192 800 219 763 250 742 C 263 733 278 728 296 724 Z',
    'M 985 726 C 1031 722 1069 756 1086 804 C 1106 858 1081 913 1037 934 C 993 957 940 939 911 911 C 886 885 884 848 901 814 C 925 767 947 733 985 726 Z',
    'M 132 773 C 193 734 238 707 292 715 C 352 716 399 720 429 746 C 450 775 431 865 399 893 C 380 910 370 915 337 920 C 288 943 253 947 209 953 L 130 955 Z',
  ];
  const limbMeshes = [
    { bounds: [134, 710, 440, 957], pivot: [391, 779] },
    { bounds: [865, 710, 1130, 965], pivot: [982, 780] },
    { bounds: [137, 899, 554, 1242], pivot: [382, 950] },
    { bounds: [677, 898, 1133, 1253], pivot: [850, 957] },
  ];

  function contourTexture(gl, paths) {
    const width = 1254;
    const height = 550;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const painter = canvas.getContext('2d', { willReadFrequently: true });
    const rgba = new Uint8Array(width * height * 4);
    painter.fillStyle = '#fff';
    paths.forEach((path, channel) => {
      painter.clearRect(0, 0, width, height);
      painter.save();
      painter.translate(0, -704);
      painter.filter = paths === hiddenForms && channel === 3 ? 'blur(2px)' : 'blur(0.85px)';
      painter.fill(new Path2D(path));
      painter.restore();
      const pixels = painter.getImageData(0, 0, width, height).data;
      for (let offset = 0; offset < pixels.length; offset += 4) rgba[offset + channel] = pixels[offset + 3];
    });
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    textureParameters(gl);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    return texture;
  }

  function textureParameters(gl) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  function gridMesh(gl, [left, top, right, bottom], columns, rows) {
    const points = [];
    const triangles = [];
    for (let row = 0; row <= rows; row += 1) {
      for (let column = 0; column <= columns; column += 1) {
        points.push(left + column / columns * (right - left), top + row / rows * (bottom - top));
        if (row >= rows || column >= columns) continue;
        const a = row * (columns + 1) + column;
        const b = a + columns + 1;
        triangles.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const grid = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, grid);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    const index = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
    return { grid, index, length: triangles.length };
  }

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  function renderer(canvas, textureImage) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) return null;
    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    gl.useProgram(program);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const meshes = [gridMesh(gl, [0, 0, 1254, 1254], 96, 96),
      ...limbMeshes.map((part) => gridMesh(gl, part.bounds, 14, 16)),
      gridMesh(gl, [760, 700, 1056, 942], 24, 20)];
    const pixel = gl.getAttribLocation(program, 'aPixel');
    gl.enableVertexAttribArray(pixel);
    const sampler = (name, index) => {
      gl.activeTexture(gl.TEXTURE0 + index);
      gl.uniform1i(gl.getUniformLocation(program, name), index);
    };
    sampler('uCuts', 1);
    const cuts = contourTexture(gl, visibleLimbs);
    sampler('uForms', 2);
    const forms = contourTexture(gl, hiddenForms);
    sampler('uImage', 0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textureImage);
    textureParameters(gl);
    const uniforms = Object.fromEntries(['Body', 'Travel', 'Head', 'Scarf', 'Eyes', 'Blush', 'Part', 'Pivot', 'PartPose', 'Moves', 'FootContact']
      .map((name) => [name, gl.getUniformLocation(program, `u${name}`)]));
    const rest = [0, 0, 0];
    function drawMesh(part, pose = rest) {
      const { grid, index, length } = meshes[part];
      gl.bindBuffer(gl.ARRAY_BUFFER, grid);
      gl.vertexAttribPointer(pixel, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
      gl.uniform1i(uniforms.Part, part);
      if (part > 0 && part < 5) {
        gl.uniform2fv(uniforms.Pivot, limbMeshes[part - 1].pivot);
        gl.uniform3fv(uniforms.PartPose, pose.slice(0, 3));
        gl.uniform1f(uniforms.FootContact, pose[3] ?? 0);
      }
      gl.drawElements(gl.TRIANGLES, length, gl.UNSIGNED_SHORT, 0);
    }
    return {
      draw(body, travel, head, scarf, eyes, limbs, blush) {
        const moving = limbs.map(([x, y, angle, contact = 0]) => ease(Math.hypot(x, y, angle * 170, contact * 17) / 2));
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform4fv(uniforms.Body, body);
        gl.uniform2fv(uniforms.Travel, travel);
        gl.uniform4fv(uniforms.Head, head);
        gl.uniform1f(uniforms.Scarf, scarf);
        gl.uniform4fv(uniforms.Eyes, eyes);
        gl.uniform1f(uniforms.Blush, blush);
        gl.uniform4fv(uniforms.Moves, moving);
        drawMesh(0);
        if (moving[0]) drawMesh(1, limbs[0]);
        if (moving[1]) {
          drawMesh(2, limbs[1]);
          drawMesh(5);
        }
        if (moving[0] || moving[1] || moving[2]) drawMesh(3, limbs[2]);
        if (moving[0] || moving[1] || moving[3]) drawMesh(4, limbs[3]);
      },
      resize(size) { gl.viewport(0, 0, size, size); },
      destroy() {
        [texture, cuts, forms].forEach((layer) => gl.deleteTexture(layer));
        meshes.forEach(({ grid, index }) => { gl.deleteBuffer(grid); gl.deleteBuffer(index); });
        gl.deleteProgram(program);
      },
    };
  }

  const isCelebration = (action) => action === 'report' || action === 'finish';
  const touchActions = ['pet', 'hug', 'ear-left', 'ear-right'];
  const durationByAction = { finish: 2.02, report: 1.40, jump: 1.38, stretch: 2.22, hug: 1.73, 'ear-left': .81, 'ear-right': .81 };
  const mix = (a, b, weight) => a + (b - a) * weight;

  function beat(action, age, petUntil = 0, petDirection = 0) {
    let lift = 0, jump = 0, right = 0, tuck = 0, squash = 0, tilt = 0, wave = 0, squint = 0, turn = 0;
    let hug = 0, blush = 0, stretch = 0;
    if (isCelebration(action)) {
      const final = action === 'finish';
      const takeoff = final ? 0.22 : 0.16;
      const airtime = final ? 0.66 : 0.53;
      const flight = clamp((age - takeoff) / airtime, 0, 1);
      const bounce = clamp((age - 0.95) / 0.49, 0, 1);
      jump = (final ? 136 : 81) * 4 * flight * (1 - flight);
      if (final) jump += 60 * 4 * bounce * (1 - bounce);
      squash = 0.052 * Math.exp(-Math.pow((age - takeoff + 0.055) / 0.082, 2))
        + 0.063 * Math.exp(-Math.pow((age - takeoff - airtime - 0.045) / 0.076, 2));
      tuck = 8 * squash / 0.06;
      lift = ease((age - .16) / .28) * (1 - ease((age - (final ? 1.39 : .89)) / .32));
      right = final ? lift * 0.92 : 0.16 * lift;
      wave = lift * 0.21 * Math.sin((age - 0.18) * 20);
      tilt = -0.036 * lift;
      turn = final ? 0.022 * Math.sin(age * 8.3) * lift : 0;
      squint = 0.78 * ease(age / .22) * (1 - ease((age - (final ? 1.19 : .59)) / .29));
    } else if (action === 'jump') {
      const rise = clamp((age - .25) / .63, 0, 1);
      jump = 166 * 4 * rise * (1 - rise);
      const anticipate = ease(age / .16) * (1 - ease((age - .19) / .085));
      const land = Math.exp(-Math.pow((age - .945) / .09, 2));
      squash = .071 * anticipate + .068 * land - .019 * Math.sin(rise * Math.PI);
      lift = .68 * ease((age - .13) / .25) * (1 - ease((age - .82) / .34));
      right = .88 * lift;
      tuck = 14 * anticipate + 10 * land;
      squint = .22 * anticipate + .56 * land;
      tilt = .025 * lift;
    } else if (action === 'stretch') {
      stretch = ease((age - .19) / .56) * (1 - ease((age - 1.38) / .65));
      const gather = ease(age / .17) * (1 - ease((age - .19) / .32));
      squash = .035 * gather - .049 * stretch;
      tuck = 13 * gather - 18 * stretch;
      tilt = .032 * Math.sin(age * 2.7) * stretch;
      squint = .87 * stretch;
    } else if (action === 'pet') {
      const nuzzle = ease(age / .23) * (1 - ease((age - petUntil) / .43));
      tuck = 7 * nuzzle;
      tilt = nuzzle * (.079 * petDirection + .016 * Math.sin(age * 7));
      squint = .92 * nuzzle;
      blush = nuzzle;
    } else if (action === 'hug') {
      const cuddle = ease(age / .37) * (1 - ease((age - 1.07) / .59));
      hug = cuddle;
      blush = cuddle;
      squash = .038 * cuddle;
      tuck = 24 * cuddle;
      tilt = .031 * Math.sin(age * 4.5) * cuddle;
      squint = .91 * cuddle;
    } else if (action === 'ear-left' || action === 'ear-right') {
      const react = ease(age / .14) * (1 - ease((age - .25) / .5));
      tilt = react * (action === 'ear-left' ? -.032 : .032);
      squint = .26 * react;
    } else if (action) {
      const greeting = action === 'wave';
      const energy = greeting ? 1 : action === 'shy' ? 0.65 : 0.83;
      tuck = (greeting ? 24 : 31) * ease(age / .15) * (1 - ease((age - .16) / .32));
      squash = tuck / 1100;
      lift = energy * ease((age - .23) / .28) * (1 - ease((age - 1.02) / .31));
      wave = lift * 0.25 * Math.sin((age - .29) * (greeting ? 19 : 23));
      tilt = (action === 'shy' ? -0.073 : 0.056) * ease(age / .34) * (1 - ease((age - .99) / .36));
      right = action === 'double' ? 0.7 * lift : 0;
      squint = 0.9 * ease(age / .115) * (1 - ease((age - .36) / .35));
    }
    return { lift, jump, right, tuck, squash, tilt, wave, squint, turn, hug, blush, stretch };
  }

  function mount(canvas, options) {
    const { image, stage = canvas, fallback, shadow, targets, onAction = () => {} } = options;
    const reduce = global.matchMedia('(prefers-reduced-motion: reduce)');
    let view = null;
    let frameId = 0, lastTime = 0, started = 0, activeTime = 0, renderedSize = 0;
    let activeAction = null, queue = [], lastGreeting = '';
    let petUntil = 0, petDirection = 0, displayedPetDirection = 0;
    let nextBlink = 1.9, blinkAt = -2, nextTilt = 5.5, tiltAt = -5, tiltSide = 1;
    let pointerX = .5, pointerY = .35, trackingUntil = 0, gazeX = 0, gazeY = 0;
    let mode = 'idle', work = 0, targetProgress = 0, displayedProgress = 0;
    let activity = 'idle', resting = 0;
    let earLeft = 0, earRight = 0, scarf = 0, leftVelocity = 0, rightVelocity = 0, scarfVelocity = 0;
    let stopped = false, inView = true;
    let dockTarget = 0, dockLean = 0, dragTarget = 0, dragLean = 0;
    function setDockPose(side = 0, drag = 0) { dockTarget = clamp(side, -1, 1); dragTarget = clamp(drag, -1, 1); }

    function load() {
      if (stopped || view) return;
      try { view = renderer(canvas, image); }
      catch (error) { console.warn('小汇 WebGL', error); }
      if (!view) return;
      renderedSize = 0;
      resize();
      view.draw([0,0,0,0], [0,1], [0,0,0,0], 0, [0,0,1,0], [[0,0,0],[0,0,0],[0,0,0,0],[0,0,0,0]], 0);
      canvas.classList.add('is-rendering');
      fallback?.classList.add('has-renderer');
    }

    function resize() {
      const size = Math.max(1, Math.min(1512,
        Math.round(canvas.getBoundingClientRect().width * Math.min(global.devicePixelRatio || 1, 2))));
      if (renderedSize === size) return;
      renderedSize = size;
      canvas.width = canvas.height = size;
      view?.resize(size);
    }

    function pointer(event) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      pointerX = (event.clientX - rect.left) / rect.width;
      pointerY = (event.clientY - rect.top) / rect.height;
      trackingUntil = performance.now() + (event.pointerType === 'touch' ? 2200 : 16000);
    }

    function leave() { trackingUntil = 0; }

    function start(action) {
      activeAction = action;
      activeTime = 0;
      if (action === 'pet') petUntil = .58;
      if (action === 'ear-left') leftVelocity = 2.9;
      if (action === 'ear-right') rightVelocity = -2.8;
      onAction(action);
    }

    function play(action, direction = .48) {
      if (!['greeting', 'jump', 'stretch', 'report', 'finish', ...touchActions].includes(action)) return;
      if (isCelebration(action)) {
        activity = 'idle';
        if (isCelebration(activeAction)) queue.push(action);
        else { queue = []; start(action); }
        return;
      }
      if (isCelebration(activeAction)) return;
      if (action === 'jump' || action === 'stretch') {
        activity = 'idle';
        queue = [];
        start(action);
        return;
      }
      if (touchActions.includes(action)) {
        queue = [];
        if (action === 'pet') {
          petDirection = clamp(direction, -1, 1);
          if (activeAction === 'pet') { petUntil = activeTime + .52; return; }
        }
        start(action);
        return;
      }
      const choices = ['wave', 'shy', 'double'].filter((choice) => choice !== lastGreeting);
      lastGreeting = lastGreeting ? choices[Math.floor(Math.random() * choices.length)] : 'wave';
      if (!activeAction || activeTime > 0.41) start(lastGreeting);
      else queue = [lastGreeting];
    }

    function setMode(nextMode, progress = 0) {
      mode = nextMode;
      targetProgress = clamp(progress, 0, 100);
    }

    function setActivity(nextActivity) {
      if (!isCelebration(activeAction) && ['idle', 'rest'].includes(nextActivity)) activity = nextActivity;
    }

    function clearActions() {
      activeAction = null;
      activeTime = 0;
      queue = [];
      onAction(null);
    }

    function frame(now) {
      frameId = global.requestAnimationFrame(frame);
      if (!inView || document.hidden) { lastTime = now; return; }
      if (!started) started = now;
      const dt = clamp((now - (lastTime || now)) / 1000, 0, 0.05);
      lastTime = now;
      const t = (now - started) / 1000;
      if (t > nextBlink) {
        blinkAt = t;
        nextBlink = t + 2.4 + Math.random() * 3.5;
      }
      if (t > nextTilt) {
        tiltAt = t;
        tiltSide *= -1;
        nextTilt = t + 7.2 + Math.random() * 5;
      }
      if (activeAction) {
        activeTime += dt;
        const duration = activeAction === 'pet' ? petUntil + .43 : (durationByAction[activeAction] ?? 1.48);
        if (activeTime >= duration) {
          if (queue.length) start(queue.shift());
          else { activeAction = null; onAction(null); }
        }
      }

      const spring = 1 - Math.exp(-dt * 5.1);
      displayedPetDirection += (petDirection - displayedPetDirection) * (1 - Math.exp(-dt * 9));
      const pose = beat(activeAction, activeTime, petUntil, displayedPetDirection);
      const motion = reduce.matches ? 0 : 1;
      const jump = pose.jump * motion;
      resting += ((activity === 'rest' ? 1 : 0) - resting) * (1 - Math.exp(-dt * 3.3));
      work += ((mode === 'search' ? 1 : 0) - work) * spring;
      displayedProgress += (targetProgress - displayedProgress) * spring;
      const gazePhase = t * 1.16 + displayedProgress * .065;
      const tracked = now < trackingUntil;
      const dx = pointerX - .5;
      const dy = pointerY - .35 + jump / 1432;
      const proximity = 1 - ease((Math.hypot(dx, dy * .9) - .38) / .42);
      const targetX = clamp(dx * 27, -10, 10) * proximity;
      const targetY = clamp(dy * 22, -8.8, 8.8) * proximity;
      gazeX += ((tracked ? targetX : work * Math.sin(gazePhase) * 6.8) - gazeX) * spring;
      gazeY += ((tracked ? targetY : work * (-3.5 + 3 * Math.sin(gazePhase * .54))) - gazeY) * spring;
      const awakeBreath = Math.sin(t * TAU / 3.72 - .45) * .77 + Math.sin(t * TAU / 6.9) * .23;
      const breath = mix(awakeBreath, 1.25 * Math.sin(t * TAU / 5.46), resting);
      const curious = ease((t - tiltAt) / .78) * (1 - ease((t - tiltAt - .95) / 1.34)) * (1 - resting);
      dockLean += (dockTarget - dockLean) * spring;
      dragLean += (dragTarget - dragLean) * spring;
      const headAngle = dockLean * .065 + Math.sin(t * 1.11) * .010 + curious * tiltSide * .047
        + work * (.044 + Math.sin(gazePhase * .66) * .021) + pose.tilt
        + resting * (-.084 + .007 * Math.sin(t * 1.5));
      const jumpSpeed = isCelebration(activeAction) || activeAction === 'jump' ?
        (beat(activeAction, activeTime + .02).jump - pose.jump) / .02 : 0;
      const earFlex = clamp(jumpSpeed * .00029, -.148, .148);
      const leftGoal = -headAngle * .64 - earFlex - dragLean * .12 + work * 0.035 * Math.sin(t * 2.15);
      const rightGoal = -headAngle * .71 + earFlex - dragLean * .09 + work * 0.026 * Math.sin(t * 2.37 + .9);
      const scarfGoal = headAngle * .22 + earFlex * .46 - dragLean * .16 - pose.wave * .12 + Math.sin(t * 1.8) * .013;
      leftVelocity += ((leftGoal - earLeft) * 116 - leftVelocity * 9.8) * dt;
      rightVelocity += ((rightGoal - earRight) * 99 - rightVelocity * 9.2) * dt;
      scarfVelocity += ((scarfGoal - scarf) * 87 - scarfVelocity * 10.3) * dt;
      earLeft += leftVelocity * dt;
      earRight += rightVelocity * dt;
      scarf += scarfVelocity * dt;
      const blinkTime = t - blinkAt;
      const blink = ease(blinkTime / .078) * (1 - ease((blinkTime - .084) / .136));
      const openness = 1 - Math.max(blink, pose.squint, .99 * resting);
      const airborne = clamp(pose.jump * motion / (activeAction === 'jump' ? 166 : activeAction === 'finish' ? 136 : 81), 0, 1);
      const limbs = [
        [(-13 * pose.lift + 33 * pose.hug - 20 * pose.stretch + 11 * resting) * motion,
          (-15 * pose.lift - 26 * pose.hug - 25 * pose.stretch + 14 * resting) * motion,
          (.26 * pose.lift + .82 * pose.wave - .075 * pose.hug + .22 * pose.stretch) * motion],
        [(12 * pose.right - 27 * pose.hug + 20 * pose.stretch - 10 * resting) * motion,
          (-15 * pose.right - 23 * pose.hug - 22 * pose.stretch + 12 * resting) * motion,
          (-.23 * pose.right + .065 * pose.hug - .22 * pose.stretch) * motion],
        [-2.8 * airborne, -11 * airborne, -.023 * airborne, 0],
        [3.6 * airborne, -7 * airborne * airborne, .019 * airborne, 0],
      ];

      view?.draw(
        [breath * motion, jump, (pose.squash + resting * .038) * motion,
          (pose.turn) * motion],
        [0, 1],
        [headAngle * motion, (pose.tuck + breath * 2.2 + 33 * resting) * motion, earLeft * motion, earRight * motion],
        scarf * motion,
        [gazeX * motion, gazeY * motion, motion ? openness : 1 - .86 * resting, (pose.squint + .18 * resting) * motion],
        limbs,
        pose.blush,
      );
      if (shadow) {
        shadow.style.transform = `translateX(-50%) scale(${1 - jump / 460}, ${1 - jump / 650})`;
        shadow.style.opacity = String(1 - jump / 230);
      }
      if (targets) targets.style.transform = `translateY(${-jump / 1432 * 100}%)`;
      if (!view && fallback) {
        const unit = canvas.getBoundingClientRect().width / 1432;
        fallback.style.transform = `translate(-50%, -50%) translateY(${-jump * unit}px) scale(${1 + motion * breath * .007})`;
      }
    }

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    const intersection = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; });
    intersection.observe(canvas);
    const loseContext = (event) => {
      event.preventDefault();
      view = null;
      canvas.classList.remove('is-rendering');
      fallback?.classList.remove('has-renderer');
    };
    canvas.addEventListener('webglcontextlost', loseContext);
    canvas.addEventListener('webglcontextrestored', load);
    stage.addEventListener('pointermove', pointer);
    stage.addEventListener('pointerdown', pointer);
    stage.addEventListener('pointerleave', leave);
    if (image.complete && image.naturalWidth) load();
    else image.addEventListener('load', load, { once: true });
    frameId = global.requestAnimationFrame(frame);

    return {
      play, setMode, setActivity, clearActions, setDockPose,
      destroy() {
        stopped = true;
        global.cancelAnimationFrame(frameId);
        resizeObserver.disconnect();
        intersection.disconnect();
        stage.removeEventListener('pointermove', pointer);
        stage.removeEventListener('pointerdown', pointer);
        stage.removeEventListener('pointerleave', leave);
        canvas.removeEventListener('webglcontextlost', loseContext);
        canvas.removeEventListener('webglcontextrestored', load);
        image.removeEventListener('load', load);
        view?.destroy();
        canvas.classList.remove('is-rendering');
        fallback?.classList.remove('has-renderer');
        view = null;
      },
    };
  }

  global.HHBAMascot = Object.freeze({ mount });
}(window));
