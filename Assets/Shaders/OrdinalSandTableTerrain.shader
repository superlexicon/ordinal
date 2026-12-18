Shader "Ordinal/SandTableTerrainURP"
{
    Properties
    {
        _ContourInterval ("Contour Height Interval (Table Local)", Float) = 0.015
        _ContourStrength ("Contour Line Strength", Range(0, 1)) = 0.28
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" }
        LOD 200

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float _ContourInterval;
                float _ContourStrength;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float4 color      : COLOR;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 normalWS   : TEXCOORD0;
                float3 posOS      : TEXCOORD1;
                float4 color      : COLOR;
                UNITY_VERTEX_OUTPUT_STEREO
            };

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                UNITY_SETUP_INSTANCE_ID(IN);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(OUT);

                OUT.positionCS = TransformObjectToHClip(IN.positionOS.xyz);
                OUT.normalWS = TransformObjectToWorldNormal(IN.normalOS);
                OUT.posOS = IN.positionOS.xyz;
                OUT.color = IN.color;
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                Light mainLight = GetMainLight();
                float3 n = normalize(IN.normalWS);
                float ndotl = saturate(dot(n, mainLight.direction)) * 0.68 + 0.32;

                // Crisp topographic contour lines on elevated land
                float h = max(0.0, IN.posOS.y);
                float interval = max(0.002, _ContourInterval);
                float grid = abs(frac(h / interval - 0.5) - 0.5) / max(1e-4, fwidth(h / interval));
                float contourMask = (h > 0.001) ? (1.0 - saturate(grid)) * _ContourStrength : 0.0;

                float3 lit = IN.color.rgb * ndotl;
                lit = lerp(lit, lit * 0.45, contourMask);
                return half4(lit, 1.0);
            }
            ENDHLSL
        }
    }
}
