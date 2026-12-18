using System;
using System.Collections.Generic;
using Ordinal.CardinalSdk.Schema;
using Ordinal.Geospatial;

namespace Ordinal.Scenarios
{
    /// <summary>
    /// Built-in multi-echelon benchmark scenarios ("Platoon to President") matching Cardinal v0.1's
    /// three stochastic model packs: Tactical, Operational, and Strategic.
    /// </summary>
    public static class EchelonBenchmarkPresets
    {
        public static MonteCarloRequest CreatePreset(EchelonPack echelon, uint numRollouts = 2000)
        {
            return echelon switch
            {
                EchelonPack.Tactical => CreateTacticalBreachPreset(numRollouts),
                EchelonPack.Operational => CreateOperationalSalvoCorridorPreset(numRollouts),
                EchelonPack.Strategic => CreateStrategicStraitPreset(numRollouts),
                _ => CreateTacticalBreachPreset(numRollouts)
            };
        }

        /// <summary>
        /// Pack A (Tactical: Company Team, 4 km x 4 km, dt = 15s, 90-min horizon):
        /// Combined-arms river/minefield breach ("Objective Iron Crossing").
        /// Exercises 3D terrain LOS, Markov suppression, Binomial direct/indirect Pk, and Weibull breach friction.
        /// </summary>
        public static MonteCarloRequest CreateTacticalBreachPreset(uint numRollouts = 2000)
        {
            const int N = 32;
            var terrain = BuildSyntheticTerrain(N, N, cellSizeM: 125f, ridgeCol: 20, riverCol: 15);

            var scenario = new ScenarioSpec
            {
                scenario_id = "tac_iron_crossing_v1",
                title = "Objective Iron Crossing (Company Combined-Arms Breach)",
                description = "Synchronize mortar smoke/suppression and tank overwatch on Ridge West while Sappers breach Minefield Bravo for Mech Assault.",
                echelon = EchelonPack.Tactical,
                terrain = terrain,
                objective_x_m = 3100f,
                objective_y_m = 2000f,
                objective_radius_m = 300f,
                units = new List<UnitSpec>
                {
                    new UnitSpec
                    {
                        unit_id = "blue_tank_sbf",
                        callsign = " Saber-1 (Tank Plt Overwatch)",
                        sidc = "10031000131205000000",
                        faction = Faction.Blue,
                        pos_x_m = 600f, pos_y_m = 2500f,
                        initial_strength = 100f, max_speed_mps = 9f,
                        weapon_range_m = 2800f, sensor_range_m = 3500f,
                        direct_fire_lethality = 0.11f, armor_resilience = 1.6f
                    },
                    new UnitSpec
                    {
                        unit_id = "blue_mortars",
                        callsign = "Hammer-4 (120mm Mortar Sec)",
                        sidc = "10031000131303000000",
                        faction = Faction.Blue,
                        pos_x_m = 400f, pos_y_m = 1600f,
                        initial_strength = 100f, max_speed_mps = 6f,
                        weapon_range_m = 4500f, sensor_range_m = 2500f,
                        salvo_size = 8, salvo_p_hit = 0.35f, direct_fire_lethality = 0.06f
                    },
                    new UnitSpec
                    {
                        unit_id = "blue_sappers",
                        callsign = "Badger-2 (Combat Engineers)",
                        sidc = "10031000131407000000",
                        faction = Faction.Blue,
                        pos_x_m = 900f, pos_y_m = 1950f,
                        initial_strength = 100f, max_speed_mps = 7.5f,
                        weapon_range_m = 800f, sensor_range_m = 1800f,
                        direct_fire_lethality = 0.04f, armor_resilience = 1.2f
                    },
                    new UnitSpec
                    {
                        unit_id = "blue_mech_assault",
                        callsign = "Vanguard-6 (Mech Inf Coy Team)",
                        sidc = "10031000141211000000",
                        faction = Faction.Blue,
                        pos_x_m = 700f, pos_y_m = 1900f,
                        initial_strength = 125f, max_speed_mps = 8.5f,
                        weapon_range_m = 1800f, sensor_range_m = 2600f,
                        direct_fire_lethality = 0.095f, armor_resilience = 1.4f
                    },
                    new UnitSpec
                    {
                        unit_id = "red_atgm_ridge",
                        callsign = "Red ATGM Strongpoint",
                        sidc = "10061000131204000000",
                        faction = Faction.Red,
                        pos_x_m = 2550f, pos_y_m = 2250f,
                        initial_strength = 75f, max_speed_mps = 3f,
                        weapon_range_m = 3000f, sensor_range_m = 3600f,
                        direct_fire_lethality = 0.11f, armor_resilience = 1.3f
                    },
                    new UnitSpec
                    {
                        unit_id = "red_mech_reserve",
                        callsign = "Red Tactical Reserve",
                        sidc = "10061000131211000000",
                        faction = Faction.Red,
                        pos_x_m = 3500f, pos_y_m = 1200f,
                        initial_strength = 65f, max_speed_mps = 7.0f,
                        weapon_range_m = 2000f, sensor_range_m = 2800f,
                        direct_fire_lethality = 0.085f, armor_resilience = 1.25f
                    }
                }
            };

            var plan = new PlanSpec
            {
                plan_id = "plan_iron_crossing_coa_a",
                coa_name = "COA Alpha: Suppress-Breach-Exploit",
                sync_matrix = new List<SyncTaskSpec>
                {
                    new SyncTaskSpec
                    {
                        task_id = "t1_occupy_sbf",
                        assigned_unit_id = "blue_tank_sbf",
                        kind = TaskKind.SupportByFire,
                        earliest_start_sec = 0f,
                        target_x_m = 1450f, target_y_m = 2450f,
                        target_unit_id = "red_atgm_ridge",
                        expected_duration_sec = 240f
                    },
                    new SyncTaskSpec
                    {
                        task_id = "t2_mortar_suppress",
                        assigned_unit_id = "blue_mortars",
                        kind = TaskKind.LaunchSalvo,
                        earliest_start_sec = 120f,
                        depends_on_task_ids = new[] { "t1_occupy_sbf" },
                        c2_delay_sec = 20f,
                        target_unit_id = "red_atgm_ridge",
                        expected_duration_sec = 360f
                    },
                    new SyncTaskSpec
                    {
                        task_id = "t3_sapper_breach",
                        assigned_unit_id = "blue_sappers",
                        kind = TaskKind.BreachObstacle,
                        earliest_start_sec = 180f,
                        depends_on_task_ids = new[] { "t1_occupy_sbf" },
                        c2_delay_sec = 30f,
                        target_x_m = 1875f, target_y_m = 2000f,
                        expected_duration_sec = 480f,
                        weibull_shape_k = 1.9f // Right-skewed breach friction tail!
                    },
                    new SyncTaskSpec
                    {
                        task_id = "t4_assault_objective",
                        assigned_unit_id = "blue_mech_assault",
                        kind = TaskKind.MoveAlongAxis,
                        earliest_start_sec = 300f,
                        depends_on_task_ids = new[] { "t3_sapper_breach" },
                        c2_delay_sec = 35f,
                        target_x_m = 3100f, target_y_m = 2000f,
                        expected_duration_sec = 900f
                    }
                }
            };

            return new MonteCarloRequest
            {
                master_seed = 20261211UL,
                num_rollouts = numRollouts,
                dt_sec = 15f,
                horizon_sec = 3600f,
                prefer_gpu = true,
                scenario = scenario,
                plan = plan
            };
        }

        /// <summary>
        /// Pack B (Operational: Joint Brigade/Division, 128 km x 128 km, dt = 300s, 24-hr horizon):
        /// Exercises Stochastic Lanchester corridor maneuver, Hughes Salvo missile/drone saturation vs. IADS, and logistics convoys.
        /// </summary>
        public static MonteCarloRequest CreateOperationalSalvoCorridorPreset(uint numRollouts = 2000)
        {
            const int N = 32;
            var terrain = BuildSyntheticTerrain(N, N, cellSizeM: 4000f, ridgeCol: 22, riverCol: 16);

            var scenario = new ScenarioSpec
            {
                scenario_id = "ops_northern_corridor_v1",
                title = "Operation Northern Corridor (Joint Brigade Maneuver & Salvo Strike)",
                description = "Degrade Red IADS via synchronized loitering-munition/cruise-missile salvos before committing Armored Brigade along Highway 7.",
                echelon = EchelonPack.Operational,
                terrain = terrain,
                objective_x_m = 102000f,
                objective_y_m = 64000f,
                objective_radius_m = 8000f,
                units = new List<UnitSpec>
                {
                    new UnitSpec
                    {
                        unit_id = "blue_strike_regt",
                        callsign = "Longbow (Long-Range Fires & UAS)",
                        sidc = "10031000161306000000",
                        faction = Faction.Blue,
                        pos_x_m = 16000f, pos_y_m = 58000f,
                        initial_strength = 100f, max_speed_mps = 12f,
                        weapon_range_m = 110000f, sensor_range_m = 95000f,
                        salvo_size = 36, salvo_p_hit = 0.62f,
                        intercept_capacity = 12, intercept_p_kill = 0.70f
                    },
                    new UnitSpec
                    {
                        unit_id = "blue_armor_bde",
                        callsign = "Ironclad (1st Armored Brigade)",
                        sidc = "10031000181205000000",
                        faction = Faction.Blue,
                        pos_x_m = 24000f, pos_y_m = 64000f,
                        initial_strength = 100f, max_speed_mps = 7.5f,
                        weapon_range_m = 18000f, sensor_range_m = 32000f,
                        direct_fire_lethality = 0.08f, armor_resilience = 1.5f,
                        intercept_capacity = 8, intercept_p_kill = 0.60f
                    },
                    new UnitSpec
                    {
                        unit_id = "blue_sustainment_bn",
                        callsign = "Atlas (Forward Sustainment Convoy)",
                        sidc = "10031000161636000000",
                        faction = Faction.Blue,
                        pos_x_m = 10000f, pos_y_m = 64000f,
                        initial_strength = 100f, max_speed_mps = 9f,
                        ammo_stock = 200f, fuel_stock = 200f
                    },
                    new UnitSpec
                    {
                        unit_id = "red_iads_regt",
                        callsign = "Red Layered IADS & Strike Bn",
                        sidc = "10061000161301000000",
                        faction = Faction.Red,
                        pos_x_m = 94000f, pos_y_m = 68000f,
                        initial_strength = 100f, max_speed_mps = 4f,
                        weapon_range_m = 95000f, sensor_range_m = 110000f,
                        salvo_size = 24, salvo_p_hit = 0.55f,
                        intercept_capacity = 26, intercept_p_kill = 0.68f
                    },
                    new UnitSpec
                    {
                        unit_id = "red_motor_rifles",
                        callsign = "Red Defending Motor Rifle Bde",
                        sidc = "10061000181211000000",
                        faction = Faction.Red,
                        pos_x_m = 98000f, pos_y_m = 62000f,
                        initial_strength = 100f, max_speed_mps = 6f,
                        weapon_range_m = 22000f, sensor_range_m = 36000f,
                        direct_fire_lethality = 0.085f, armor_resilience = 1.35f
                    }
                }
            };

            var plan = new PlanSpec
            {
                plan_id = "plan_northern_corridor_coa_a",
                coa_name = "COA Alpha: SEAD Salvo Saturation then Armored Exploitation",
                sync_matrix = new List<SyncTaskSpec>
                {
                    new SyncTaskSpec
                    {
                        task_id = "op1_sead_salvo",
                        assigned_unit_id = "blue_strike_regt",
                        kind = TaskKind.LaunchSalvo,
                        earliest_start_sec = 0f,
                        target_unit_id = "red_iads_regt",
                        expected_duration_sec = 3600f
                    },
                    new SyncTaskSpec
                    {
                        task_id = "op2_armor_advance",
                        assigned_unit_id = "blue_armor_bde",
                        kind = TaskKind.MoveAlongAxis,
                        earliest_start_sec = 1800f,
                        depends_on_task_ids = new[] { "op1_sead_salvo" },
                        c2_delay_sec = 600f,
                        target_x_m = 102000f, target_y_m = 64000f,
                        expected_duration_sec = 28800f
                    },
                    new SyncTaskSpec
                    {
                        task_id = "op3_forward_resupply",
                        assigned_unit_id = "blue_sustainment_bn",
                        kind = TaskKind.SustainmentConvoy,
                        earliest_start_sec = 7200f,
                        depends_on_task_ids = new[] { "op1_sead_salvo" },
                        c2_delay_sec = 900f,
                        target_x_m = 68000f, target_y_m = 64000f,
                        expected_duration_sec = 18000f
                    }
                }
            };

            return new MonteCarloRequest
            {
                master_seed = 20261211UL,
                num_rollouts = numRollouts,
                dt_sec = 300f,
                horizon_sec = 86400f,
                prefer_gpu = true,
                scenario = scenario,
                plan = plan
            };
        }

        /// <summary>
        /// Pack C (Strategic: CHOD / Presidential NSC, 1,280 km Theater, dt = 3600s, 14-day horizon):
        /// Exercises sealift/airlift sustainment bounds, multi-domain cyber/space C2 shocks, and Bayesian escalation thresholds.
        /// </summary>
        public static MonteCarloRequest CreateStrategicStraitPreset(uint numRollouts = 2000)
        {
            const int N = 32;
            var terrain = BuildSyntheticTerrain(N, N, cellSizeM: 40000f, ridgeCol: 24, riverCol: 17);

            var scenario = new ScenarioSpec
            {
                scenario_id = "strat_directive_horizon_v1",
                title = "Directive Horizon (Theater Maritime Strait Deterrence & Sustainment)",
                description = "Keep maritime corridor open via Joint Task Force & airlift/sealift replenishment while managing strategic escalation thresholds.",
                echelon = EchelonPack.Strategic,
                terrain = terrain,
                objective_x_m = 820000f,
                objective_y_m = 640000f,
                objective_radius_m = 80000f,
                units = new List<UnitSpec>
                {
                    new UnitSpec
                    {
                        unit_id = "blue_jtf_maritime",
                        callsign = "CTF-70 (Carrier & Surface Strike Group)",
                        sidc = "10033000001200000000",
                        faction = Faction.Blue,
                        pos_x_m = 320000f, pos_y_m = 620000f,
                        initial_strength = 100f, max_speed_mps = 14f,
                        weapon_range_m = 550000f, sensor_range_m = 650000f,
                        salvo_size = 48, salvo_p_hit = 0.65f,
                        intercept_capacity = 44, intercept_p_kill = 0.78f,
                        direct_fire_lethality = 0.015f,
                        armor_resilience = 1.6f
                    },
                    new UnitSpec
                    {
                        unit_id = "blue_strategic_lift",
                        callsign = "TRANSCOM Air/Sealift Corridor",
                        sidc = "10031000211636000000",
                        faction = Faction.Blue,
                        pos_x_m = 120000f, pos_y_m = 640000f,
                        initial_strength = 100f, max_speed_mps = 11f,
                        ammo_stock = 350f, fuel_stock = 350f,
                        intercept_capacity = 14, intercept_p_kill = 0.70f,
                        direct_fire_lethality = 0.0f
                    },
                    new UnitSpec
                    {
                        unit_id = "red_a2ad_command",
                        callsign = "Red Theater A2/AD & Blockade Force",
                        sidc = "10061000211306000000",
                        faction = Faction.Red,
                        pos_x_m = 960000f, pos_y_m = 660000f,
                        initial_strength = 100f, max_speed_mps = 4f,
                        weapon_range_m = 600000f, sensor_range_m = 700000f,
                        salvo_size = 52, salvo_p_hit = 0.54f,
                        intercept_capacity = 36, intercept_p_kill = 0.70f,
                        direct_fire_lethality = 0.015f,
                        armor_resilience = 1.5f
                    }
                }
            };

            var plan = new PlanSpec
            {
                plan_id = "plan_directive_horizon_measured",
                coa_name = "Presidential Option B: Measured Maritime Escort & Defensive IADS",
                sync_matrix = new List<SyncTaskSpec>
                {
                    new SyncTaskSpec
                    {
                        task_id = "st1_defensive_iads_umbrella",
                        assigned_unit_id = "blue_jtf_maritime",
                        kind = TaskKind.AirDefenseScreen,
                        earliest_start_sec = 0f,
                        target_x_m = 760000f, target_y_m = 640000f,
                        expected_duration_sec = 172800f
                    },
                    new SyncTaskSpec
                    {
                        task_id = "st2_sustainment_corridor",
                        assigned_unit_id = "blue_strategic_lift",
                        kind = TaskKind.SustainmentConvoy,
                        earliest_start_sec = 21600f,
                        depends_on_task_ids = new[] { "st1_defensive_iads_umbrella" },
                        c2_delay_sec = 7200f,
                        target_x_m = 820000f, target_y_m = 640000f,
                        expected_duration_sec = 432000f
                    },
                    new SyncTaskSpec
                    {
                        task_id = "st3_deterrence_posture",
                        assigned_unit_id = "blue_jtf_maritime",
                        kind = TaskKind.EscalationPosture,
                        earliest_start_sec = 86400f,
                        depends_on_task_ids = new[] { "st1_defensive_iads_umbrella" },
                        c2_delay_sec = 14400f,
                        target_unit_id = "red_a2ad_command",
                        expected_duration_sec = 259200f
                    }
                }
            };

            return new MonteCarloRequest
            {
                master_seed = 20261211UL,
                num_rollouts = numRollouts,
                dt_sec = 3600f,
                horizon_sec = 1209600f, // 14 days
                prefer_gpu = true,
                scenario = scenario,
                plan = plan
            };
        }

        private static Vector2 SgLatLonToXy(float lat, float lon, float cellSizeM)
        {
            float gx = Mathf.Clamp01((lon - 103.5300f) / (104.1000f - 103.5300f)) * 63f;
            float gy = Mathf.Clamp01((lat - 1.2000f) / (1.6400f - 1.2000f)) * 63f;
            return new Vector2(gx * cellSizeM, gy * cellSizeM);
        }

        /// <summary>
        /// Regional Theater Preset: Singapore & Southern Johor Strait Real 64x64 DEM Dual-Corridor & IADS Operation.
        /// </summary>
        public static MonteCarloRequest CreateSingaporeJohorTheaterPreset(uint numRollouts = 5000)
        {
            TerrainGridSpec terrain = TopographicDemLoader.BuildOfflineSingaporeJohorTerrain();
            float cs = terrain.cell_size_meters;

            Vector2 obj = SgLatLonToXy(1.5850f, 103.6650f, cs);
            Vector2 himars = SgLatLonToXy(1.3650f, 103.7100f, cs);
            Vector2 woodlandsBde = SgLatLonToXy(1.4250f, 103.7720f, cs);
            Vector2 tuasBde = SgLatLonToXy(1.3380f, 103.6420f, cs);
            Vector2 css = SgLatLonToXy(1.3550f, 103.7950f, cs);
            Vector2 jbHub = SgLatLonToXy(1.4950f, 103.7450f, cs);
            Vector2 redFires = SgLatLonToXy(1.6150f, 103.7200f, cs);
            Vector2 redBlock = SgLatLonToXy(1.5750f, 103.6750f, cs);
            Vector2 redFlank = SgLatLonToXy(1.5450f, 103.8550f, cs);

            var scenario = new ScenarioSpec
            {
                scenario_id = "sg_my_strait_defense_v2",
                title = "Singapore-Johor Strait Theater (Real DEM Dual-Corridor & IADS Operation)",
                description = "Real SRTM/Terrarium 64x64 elevation & strait bathymetry: synchronize precision salvos with dual mechanized axes across Woodlands Causeway & Tuas Second Link.",
                echelon = EchelonPack.Operational,
                terrain = terrain,
                objective_x_m = obj.x,
                objective_y_m = obj.y,
                objective_radius_m = 4800f,
                units = new List<UnitSpec>
                {
                    new UnitSpec
                    {
                        unit_id = "blue_himars_uas",
                        callsign = "Strike-23 (HIMARS & Loitering UAS Regt)",
                        sidc = "10031000161306000000",
                        faction = Faction.Blue,
                        pos_x_m = himars.x, pos_y_m = himars.y,
                        initial_strength = 100f, max_speed_mps = 11f,
                        weapon_range_m = 72000f, sensor_range_m = 68000f,
                        salvo_size = 34, salvo_p_hit = 0.64f,
                        intercept_capacity = 22, intercept_p_kill = 0.78f
                    },
                    new UnitSpec
                    {
                        unit_id = "blue_causeway_bde",
                        callsign = "Spearhead-1 (Armored Bde — Woodlands Causeway Axis)",
                        sidc = "10031000181205000000",
                        faction = Faction.Blue,
                        pos_x_m = woodlandsBde.x, pos_y_m = woodlandsBde.y,
                        initial_strength = 115f, max_speed_mps = 9.0f,
                        weapon_range_m = 14000f, sensor_range_m = 26000f,
                        direct_fire_lethality = 0.09f, armor_resilience = 1.55f,
                        intercept_capacity = 10, intercept_p_kill = 0.68f
                    },
                    new UnitSpec
                    {
                        unit_id = "blue_tuas_bde",
                        callsign = "Falcon-2 (Mech Bde — Tuas Second Link Axis)",
                        sidc = "10031000181211000000",
                        faction = Faction.Blue,
                        pos_x_m = tuasBde.x, pos_y_m = tuasBde.y,
                        initial_strength = 105f, max_speed_mps = 9.2f,
                        weapon_range_m = 13500f, sensor_range_m = 25000f,
                        direct_fire_lethality = 0.085f, armor_resilience = 1.45f,
                        intercept_capacity = 8, intercept_p_kill = 0.65f
                    },
                    new UnitSpec
                    {
                        unit_id = "blue_combat_sustainment",
                        callsign = "CSS Forward Bridging & Resupply Group",
                        sidc = "10031000161636000000",
                        faction = Faction.Blue,
                        pos_x_m = css.x, pos_y_m = css.y,
                        initial_strength = 100f, max_speed_mps = 9.5f,
                        ammo_stock = 240f, fuel_stock = 240f
                    },
                    new UnitSpec
                    {
                        unit_id = "red_corridor_fires",
                        callsign = "Red Northern Rockets & Layered IADS Regt",
                        sidc = "10061000161301000000",
                        faction = Faction.Red,
                        pos_x_m = redFires.x, pos_y_m = redFires.y,
                        initial_strength = 95f, max_speed_mps = 4f,
                        weapon_range_m = 62000f, sensor_range_m = 70000f,
                        salvo_size = 26, salvo_p_hit = 0.54f,
                        intercept_capacity = 24, intercept_p_kill = 0.66f
                    },
                    new UnitSpec
                    {
                        unit_id = "red_mech_blocking",
                        callsign = "Red Senai Highway Blocking Bde",
                        sidc = "10061000181211000000",
                        faction = Faction.Red,
                        pos_x_m = redBlock.x, pos_y_m = redBlock.y,
                        initial_strength = 95f, max_speed_mps = 5.5f,
                        weapon_range_m = 15000f, sensor_range_m = 28000f,
                        direct_fire_lethality = 0.088f, armor_resilience = 1.38f
                    },
                    new UnitSpec
                    {
                        unit_id = "red_eastern_reserve",
                        callsign = "Red Eastern Mobile Counterattack Bn",
                        sidc = "10061000161205000000",
                        faction = Faction.Red,
                        pos_x_m = redFlank.x, pos_y_m = redFlank.y,
                        initial_strength = 75f, max_speed_mps = 8.5f,
                        weapon_range_m = 14000f, sensor_range_m = 25000f,
                        direct_fire_lethality = 0.082f, armor_resilience = 1.32f
                    }
                }
            };

            var plan = new PlanSpec
            {
                plan_id = "plan_sg_johor_dual_corridor",
                coa_name = "COA Alpha: SEAD Salvo + Dual Causeway & Second-Link Pincer",
                sync_matrix = new List<SyncTaskSpec>
                {
                    new SyncTaskSpec
                    {
                        task_id = "sg1_sead_counter_battery",
                        assigned_unit_id = "blue_himars_uas",
                        kind = TaskKind.LaunchSalvo,
                        earliest_start_sec = 0f,
                        target_unit_id = "red_corridor_fires",
                        expected_duration_sec = 2400f
                    },
                    new SyncTaskSpec
                    {
                        task_id = "sg2_woodlands_causeway_advance",
                        assigned_unit_id = "blue_causeway_bde",
                        kind = TaskKind.MoveAlongAxis,
                        earliest_start_sec = 900f,
                        depends_on_task_ids = new[] { "sg1_sead_counter_battery" },
                        c2_delay_sec = 300f,
                        target_x_m = obj.x, target_y_m = obj.y,
                        expected_duration_sec = 14400f
                    },
                    new SyncTaskSpec
                    {
                        task_id = "sg3_tuas_second_link_pincer",
                        assigned_unit_id = "blue_tuas_bde",
                        kind = TaskKind.MoveAlongAxis,
                        earliest_start_sec = 900f,
                        depends_on_task_ids = new[] { "sg1_sead_counter_battery" },
                        c2_delay_sec = 300f,
                        target_x_m = obj.x, target_y_m = obj.y,
                        expected_duration_sec = 14400f
                    },
                    new SyncTaskSpec
                    {
                        task_id = "sg4_causeway_forward_resupply",
                        assigned_unit_id = "blue_combat_sustainment",
                        kind = TaskKind.SustainmentConvoy,
                        earliest_start_sec = 3600f,
                        depends_on_task_ids = new[] { "sg1_sead_counter_battery" },
                        c2_delay_sec = 450f,
                        target_x_m = jbHub.x, target_y_m = jbHub.y,
                        expected_duration_sec = 10800f
                    }
                }
            };

            return new MonteCarloRequest
            {
                master_seed = 20261211UL,
                num_rollouts = numRollouts,
                dt_sec = 180f,
                horizon_sec = 43200f,
                prefer_gpu = true,
                scenario = scenario,
                plan = plan
            };
        }

        private static TerrainGridSpec BuildSyntheticTerrain(
            int width,
            int height,
            float cellSizeM,
            int ridgeCol,
            int riverCol)
        {
            var elev = new float[width * height];
            var mob = new float[width * height];

            for (int y = 0; y < height; y++)
            {
                for (int x = 0; x < width; x++)
                {
                    int idx = y * width + x;
                    float dxRidge = x - ridgeCol;
                    float ridge = 85f * (float)Math.Exp(-(dxRidge * dxRidge) / 7.5f);
                    float undulation = 14f * (float)Math.Sin(x * 0.35f) * (float)Math.Cos(y * 0.28f);
                    elev[idx] = Math.Max(0f, 20f + ridge + undulation);

                    // River / obstacle belt with a narrow crossing corridor near center y
                    if (x == riverCol && Math.Abs(y - height / 2) > 1)
                    {
                        mob[idx] = 0.22f;
                    }
                    else if (Math.Abs(dxRidge) <= 1.2f)
                    {
                        mob[idx] = 0.65f;
                    }
                    else
                    {
                        mob[idx] = 1.0f;
                    }
                }
            }

            return new TerrainGridSpec
            {
                width = width,
                height = height,
                cell_size_meters = cellSizeM,
                elevation_m = elev,
                mobility_factor = mob
            };
        }
    }
}
