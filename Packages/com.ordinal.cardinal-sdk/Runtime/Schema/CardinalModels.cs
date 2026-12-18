using System;
using System.Collections.Generic;
using UnityEngine;

namespace Ordinal.CardinalSdk.Schema
{
    /// <summary>
    /// Multi-Resolution Modeling (MRM) echelon packs supported by Cardinal.
    /// </summary>
    [Serializable]
    public enum EchelonPack
    {
        Tactical = 0,     // Platoon – Battalion: 3D LOS, Binomial Pk, Markov Suppression, Weibull Breach
        Operational = 1,  // Brigade – Corps: Stochastic Lanchester, Hughes Salvo, ISR-Fires Queue, Logistics
        Strategic = 2     // CHOD – President: Stockpile/Lift Flow, Multi-Domain Shocks, Bayesian Escalation
    }

    [Serializable]
    public enum Faction
    {
        Blue = 0,
        Red = 1,
        Neutral = 2
    }

    [Serializable]
    public enum TaskKind
    {
        HoldAndDefend = 0,
        MoveAlongAxis = 1,
        SupportByFire = 2,
        BreachObstacle = 3,
        LaunchSalvo = 4,
        AirDefenseScreen = 5,
        SustainmentConvoy = 6,
        EscalationPosture = 7,
        DeploySmokeScreen = 8,
        DroneSwarmReconStrike = 9,
        ForwardReconnaissance = 10
    }

    [Serializable]
    public enum SuppressionState
    {
        Effective = 0,
        Pinned = 1,
        Broken = 2
    }

    [Serializable]
    public enum MobilityDomain
    {
        Ground = 0,
        Amphibious = 1,
        RotaryAir = 2,
        FixedWingAir = 3,
        Naval = 4,
        Subsurface = 5
    }

    [Serializable]
    public enum UnitCombatClass
    {
        AutoInfer = 0,
        SoftInfantry = 1,
        LightMechanized = 2,
        HeavyArmor = 3,
        AntiTankTeam = 4,
        ArtilleryFires = 5,
        AirDefenseShrad = 6,
        LogisticsHq = 7,
        RotaryDroneAir = 8,
        FixedWingAir = 9,
        NavalCombatant = 10,
        SubmarineAttack = 11,
        AewcC4isr = 12
    }

    [Serializable]
    public enum ContingencyTriggerKind
    {
        TimeAndDependenciesOnly = 0,
        OnSpearheadPinnedOrAttrited = 1,
        OnPrimaryCrossingBlocked = 2,
        OnHighValueEnemySpotted = 3,
        OnForwardSupplyLow = 4,
        OnHigherHqReinforcementCall = 5
    }

    [Serializable]
    public enum CommandEchelonTier
    {
        NationalDefense = 0,
        TheaterArmy = 1,
        DivisionBrigade = 2,
        CompanyPlatoon = 3
    }

    [Serializable]
    public enum CommanderBotPersona
    {
        StandardRegular = 0,
        EliteVeteran = 1,
        GreenInexperienced = 2,
        AggressiveManeuver = 3,
        CautiousMethodical = 4
    }

    [Serializable]
    public class CommandSeatSpec
    {
        public string seat_id = "";
        public string display_title = "";
        public Faction faction = Faction.Blue;
        public CommandEchelonTier tier = CommandEchelonTier.DivisionBrigade;
        public string parent_seat_id = "";
        public List<string> controlled_unit_ids = new List<string>();
        public bool is_human_occupied = false;
        public string human_player_name = "";
        public CommanderBotPersona bot_persona = CommanderBotPersona.StandardRegular;
        public bool orders_locked = false;
    }

    [Serializable]
    public class TerrainGridSpec
    {
        public int width = 32;
        public int height = 32;
        public float cell_size_meters = 125.0f;
        public float[] elevation_m = Array.Empty<float>();
        public float[] mobility_factor = Array.Empty<float>(); // [0..1], 0 = impassable obstacle/river
    }

    [Serializable]
    public enum WeaponMountRole : byte
    {
        KineticGun = 0,
        GuidedAntiArmor = 1,
        StandoffStrikeSalvo = 2,
        AirMissileDefense = 3
    }

    [Serializable]
    public class WeaponMountSpec
    {
        public string mount_name = "";
        public WeaponMountRole mount_role = WeaponMountRole.KineticGun;
        public float range_m = 2500.0f;
        public float lethality_or_p_hit = 0.08f;
        public uint magazine_capacity = 40;
        public float reload_sec = 6.0f;
    }

    [Serializable]
    public enum SensorSpectrumKind : byte
    {
        MultiSpectral = 0,
        RfRadar = 1,
        EoIrThermal = 2,
        VisualAcoustic = 3,
        HullPassiveActiveSonar = 4,
        TowedVdsDippingSonar = 5
    }

    [Serializable]
    public class MultiSpectralSignatureSpec
    {
        public float rf_rcs_norm = 1.0f;
        public float ir_thermal_norm = 1.0f;
        public float eo_visual_acoustic_norm = 1.0f;
        public SensorSpectrumKind primary_sensor_spectrum = SensorSpectrumKind.MultiSpectral;
    }

    [Serializable]
    public class UnitSpec
    {
        public string unit_id = "";
        public string callsign = "";
        public string sidc = ""; // NATO APP-6D Symbol Identification Code
        public Faction faction = Faction.Blue;
        public float pos_x_m;
        public float pos_y_m;

        // Deterministic bounds & capacities
        public float initial_strength = 100.0f;
        public float max_speed_mps = 8.0f;
        public float weapon_range_m = 2500.0f;
        public float sensor_range_m = 4000.0f;
        public float ammo_stock = 100.0f;
        public float fuel_stock = 100.0f;

        // Stochastic engagement & Salvo parameters
        public float direct_fire_lethality = 0.08f;
        public int salvo_size = 0;
        public float salvo_p_hit = 0.0f;
        public int intercept_capacity = 0;
        public float intercept_p_kill = 0.0f;
        public float armor_resilience = 1.0f;
        public MobilityDomain domain = MobilityDomain.Ground;
        public UnitCombatClass combat_class = UnitCombatClass.AutoInfer;
        public float initial_fatigue_pct = 0.0f;
        public bool is_offmap_reinforcement = false;
        public bool is_concealed_deployment = false;
        public float precision_munitions_stock = 0.0f;
        public List<WeaponMountSpec> weapon_mounts = new List<WeaponMountSpec>();
        public MultiSpectralSignatureSpec signature_profile = new MultiSpectralSignatureSpec();
        public float operating_alt_or_depth_m = 0.0f;
        public float min_water_depth_or_draft_m = 0.0f;
        public float acoustic_or_fuel_alt_factor = 0.0f;
        public uint capability_flags = 0;
    }

    /// <summary>
    /// Deterministic Synchronization Matrix Task & Trigger precondition node (DAG).
    /// </summary>
    [Serializable]
    public class SyncTaskSpec
    {
        public string task_id = "";
        public string assigned_unit_id = "";
        public TaskKind kind = TaskKind.MoveAlongAxis;

        // Trigger preconditions
        public float earliest_start_sec = 0.0f;
        public string[] depends_on_task_ids = Array.Empty<string>();
        public float c2_delay_sec = 15.0f;

        // Spatial target / axis waypoint / objective
        public float target_x_m;
        public float target_y_m;
        public string target_unit_id = "";

        // Stochastic friction parameters (e.g., Weibull obstacle breach or strategic shock)
        public float expected_duration_sec = 300.0f;
        public float weibull_shape_k = 2.2f;
        public ContingencyTriggerKind trigger_condition = ContingencyTriggerKind.TimeAndDependenciesOnly;
        public float trigger_threshold = 0.65f;
        public float shoot_and_scoot_m = 0.0f;
    }

    [Serializable]
    public class LandmarkPin
    {
        public string label = "";
        public float pos_x_m;
        public float pos_y_m;
    }

    [Serializable]
    public class GeoBoundsSpec
    {
        public float min_lat_deg;
        public float max_lat_deg;
        public float min_lon_deg;
        public float max_lon_deg;
        public uint map_tile_zoom;
        public string mgrs_grid_prefix = "48N UG";
        public string building_set_key = "";
    }

    [Serializable]
    public class MissionStorylineSpec
    {
        public string operation_codename = "";
        public string archetype_badge = "";
        public string storyline_narrative = "";
        public string primary_objective = "";
        public float consolidation_deadline_sec = 0.0f;
        public string deadline_consequence = "";
        public List<string> win_criteria_chips = new List<string>();
        public List<string> plan_part_summaries = new List<string>();
    }

    [Serializable]
    public class OpordBriefing
    {
        public string classification_banner = "";
        public string command_role_title = "";
        public string higher_hq_mission = "";
        public string situation_enemy_mlcoa = "";
        public string situation_enemy_mdcoa = "";
        public string mission_statement = "";
        public string commanders_intent_purpose = "";
        public List<string> commanders_intent_key_tasks = new List<string>();
        public string commanders_intent_end_state = "";
        public string roe_and_constraints = "";
    }

    [Serializable]
    public class TacticalControlGraphic
    {
        public string graphic_id = "";
        public string graphic_kind = "PHASE_LINE";
        public string label = "";
        public Faction faction = Faction.Blue;
    }

    [Serializable]
    public class DecisionOptionSpec
    {
        public string option_id = "";
        public string label = "";
        public string doctrinal_tradeoff = "";
        public string frago_command = "";
    }

    [Serializable]
    public class DecisionPointSpec
    {
        public string dp_id = "";
        public string phase_name = "";
        public float trigger_time_sec;
        public string title = "";
        public string tactical_dilemma = "";
        public List<DecisionOptionSpec> options = new List<DecisionOptionSpec>();
        public string reporting_unit_id = "";
        public string reporting_callsign = "";
        public bool no_time_expiry = false;
        public float target_x_m = 0.0f;
        public float target_y_m = 0.0f;
    }

    [Serializable]
    public class StrategicDimeLevers
    {
        public float diplomatic_coalition_posture = 0.55f;
        public float info_cyber_counter_c2 = 0.45f;
        public uint military_roe_level = 1;
        public float economic_stockpile_surge = 0.50f;
    }

    [Serializable]
    public class UrbanBuildingFootprint
    {
        public float lat;
        public float lon;
        public float w_m;
        public float d_m;
        public float h_m;
    }

    [Serializable]
    public class UrbanBuildingDataset
    {
        public List<UrbanBuildingFootprint> woodlands = new List<UrbanBuildingFootprint>();
        public List<UrbanBuildingFootprint> tuas = new List<UrbanBuildingFootprint>();
    }

    [Serializable]
    public class ScenarioSpec
    {
        public string scenario_id = "";
        public string title = "";
        public string description = "";
        public EchelonPack echelon = EchelonPack.Tactical;
        public GeoBoundsSpec geo_bounds = new GeoBoundsSpec();
        public OpordBriefing opord = new OpordBriefing();
        public TerrainGridSpec terrain = new TerrainGridSpec();
        public List<UnitSpec> units = new List<UnitSpec>();
        public List<LandmarkPin> landmarks = new List<LandmarkPin>();
        public List<DecisionPointSpec> decision_points = new List<DecisionPointSpec>();
        public List<UrbanBuildingFootprint> dynamic_buildings = new List<UrbanBuildingFootprint>();
        public float objective_x_m;
        public float objective_y_m;
        public float objective_radius_m = 300.0f;

        // v0.3 Multi-domain environment & White-Cell Instructor / What-If injects
        public float weather_monsoon_severity = 0.0f;
        public float ew_jamming_severity = 0.0f;
        public float bridge_demolition_x_m = 0.0f;
        public float bridge_demolition_y_m = 0.0f;
        public float bridge_demolition_time_sec = 0.0f;
        // v3.0 Day/Night thermal NVG cycle
        public bool is_night_operations = false;
        // v4.0 Anti-tank minefields (slow & damage armor until breached by Combat Engineers)
        public float minefield_x_m = 0.0f;
        public float minefield_y_m = 0.0f;
        public bool minefield_active = false;
        // v5.0 Multi-Objective, Consolidation Hold Timer & Stochastic S2 Intel Uncertainty
        public bool has_secondary_objective = false;
        public float secondary_objective_x_m = 0.0f;
        public float secondary_objective_y_m = 0.0f;
        public float objective_hold_duration_sec = 0.0f;
        public float s2_intel_uncertainty_radius_m = 0.0f;
        // v8.0 Asymmetric Attack (0) vs Defend (1) Mission Posture
        public MissionPosture mission_posture = MissionPosture.Attack;
        public float pre_h_recce_duration_sec = 0.0f;
        public MissionStorylineSpec storyline = new MissionStorylineSpec();
        public string enemy_plan_name = "";
        public string enemy_difficulty_label = "MODERATE";
        public byte enemy_difficulty_tier = 2;
        public float enemy_difficulty_multiplier = 0.95f;
        public float operational_time_scale = 1.0f;
        public string blue_nation_code = "";
        public string red_nation_code = "";
        public bool has_secondary_minefield = false;
        public float secondary_minefield_x_m = 0.0f;
        public float secondary_minefield_y_m = 0.0f;
        public float blue_airbase_x_m = 0.0f;
        public float blue_airbase_y_m = 0.0f;
        public float red_airbase_x_m = 0.0f;
        public float red_airbase_y_m = 0.0f;
        public bool enable_dynamic_weather_day_cycle = false;
        public float start_local_solar_hour = 6.0f;
    }

    [Serializable]
    public class StaffAutomationConfig
    {
        public bool auto_fires_and_smoke = false;
        public bool auto_breach_and_traffic = false;
        public bool auto_recon_and_air_defense = false;
        public bool auto_logistics_and_rally = false;
        public bool auto_reserve_and_contingencies = false;
    }

    [Serializable]
    public class PlanSpec
    {
        public string plan_id = "";
        public string coa_name = "COA Alpha";
        public string main_effort_unit_id = "";
        public string reserve_unit_id = "";
        public List<SyncTaskSpec> sync_matrix = new List<SyncTaskSpec>();
        public List<TacticalControlGraphic> control_graphics = new List<TacticalControlGraphic>();
        public StrategicDimeLevers strategic_dime = new StrategicDimeLevers();
        // v3.0 1-click commander tactical posture switches
        public bool radar_emcon_silent = false;
        public bool precision_munitions_only = false;
        // v5.0 5 Composable AI Staff Battle-Process Automation Engines
        public StaffAutomationConfig staff_automation = new StaffAutomationConfig();
        // v6.0 Unified 10-Seat Blue vs Red Chain-of-Command Seats (Humans + Stochastic Bots)
        public List<CommandSeatSpec> command_seats = new List<CommandSeatSpec>();
        public string plan_origin = "TEMPLATE";
        public string template_id = "";
    }

    [Serializable]
    public class MonteCarloRequest
    {
        public ulong master_seed = 42UL;
        public uint num_rollouts = 1000;
        public float dt_sec = 15.0f;
        public float horizon_sec = 3600.0f;
        public bool prefer_gpu = true;
        public ScenarioSpec scenario = new ScenarioSpec();
        public PlanSpec plan = new PlanSpec();
    }

    [Serializable]
    public class QuantileBandPoint
    {
        public float time_sec;
        public float blue_strength_p10;
        public float blue_strength_p50;
        public float blue_strength_p90;
        public float red_strength_p10;
        public float red_strength_p50;
        public float red_strength_p90;
        public float blue_supply_p50;
        public float escalation_index_p50;
    }

    [Serializable]
    public class OutcomeClusterBranch
    {
        public uint cluster_id;
        public string label = "";
        public string failure_or_success_driver = "";
        public float probability_weight;
        public uint medoid_rollout_id; // Deterministic Philox rollout_id for zero-memory 3D replay!
        public float median_completion_time_sec;
        public float median_blue_casualty_pct;
    }

    [Serializable]
    public class DoctrinalPrincipleScore
    {
        public string principle = "";
        public float score;
        public string status = "PASS";
        public string critique = "";
    }

    [Serializable]
    public class AfterActionReview
    {
        public float command_score;
        public string grade = "";
        public string primary_bottleneck = "";
        public List<string> causal_findings = new List<string>();
        public string recommended_fix = "";
        public List<DoctrinalPrincipleScore> principle_scores = new List<DoctrinalPrincipleScore>();
    }

    [Serializable]
    public class MonteCarloResponse
    {
        public string engine_backend = "cardinal-lite-cpu";
        public uint completed_rollouts;
        public float elapsed_ms;
        public float mission_success_probability;
        public float objective_arrival_p50_sec;
        public float objective_arrival_p90_sec;
        public float mean_escalation_risk;
        public float urban_legitimacy_score = 100.0f;
        public float supply_line_integrity_pct = 100.0f;
        public uint stars_earned;
        public uint xp_awarded;
        public List<string> medals_unlocked = new List<string>();

        // Spatial terrain overlay [terrain.width * terrain.height]: probability [0..1] of contested attrition / arrival
        public float[] spatial_risk_heatmap = Array.Empty<float>();
        public float[] spatial_arrival_prob = Array.Empty<float>();

        public List<QuantileBandPoint> timeline_fan_chart = new List<QuantileBandPoint>();
        public List<OutcomeClusterBranch> outcome_branches = new List<OutcomeClusterBranch>();
        public AfterActionReview after_action_review = new AfterActionReview();
    }

    [Serializable]
    public class ReplayRequest
    {
        public MonteCarloRequest base_request = new MonteCarloRequest();
        public uint rollout_id;
    }

    [Serializable]
    public class UnitPoseSample
    {
        public string unit_id = "";
        public float pos_x_m;
        public float pos_y_m;
        public float strength;
        public float ammo;
        public float fuel = 100.0f;
        public int intercepts_left;
        public float fatigue_pct;
        public float entrench_pct;
        public SuppressionState suppression;
        public string active_task_id = "";
        public bool detected_by_blue = true;
        public bool detected_by_red = true;
        public bool is_active_on_map = true;
        public byte intel_tier_blue = 2;
        public byte intel_tier_red = 2;
        public float last_known_x_m;
        public float last_known_y_m;
        public string observed_activity = "";
        public float precision_munitions = 16.0f;
        public bool is_waterborne_transit = false;
    }

    [Serializable]
    public class ReplayFrame
    {
        public float time_sec;
        public List<UnitPoseSample> units = new List<UnitPoseSample>();
        public List<string> events = new List<string>();
    }

    [Serializable]
    public class RolloutReplayResponse
    {
        public uint rollout_id;
        public bool mission_succeeded;
        public List<ReplayFrame> frames = new List<ReplayFrame>();
    }

    [Serializable]
    public class CoaSweepRequest
    {
        public MonteCarloRequest baseline = new MonteCarloRequest();
        public uint rollouts_per_variant = 2000;
    }

    [Serializable]
    public class CoaVariantResult
    {
        public string variant_id = "";
        public string variant_name = "";
        public string parameter_change_summary = "";
        public float mission_success_probability;
        public float delta_success_probability;
        public float objective_arrival_p50_sec;
        public float mean_escalation_risk;
        public float median_blue_casualty_pct;
        public bool recommended;
    }

    [Serializable]
    public class CoaSweepResponse
    {
        public string engine_backend = "";
        public uint total_rollouts_evaluated;
        public float elapsed_ms;
        public string recommended_variant_id = "";
        public string recommendation_rationale = "";
        public List<CoaVariantResult> variants = new List<CoaVariantResult>();
    }

    [Serializable]
    public class EquipmentTemplate
    {
        public string template_id = "";
        public string display_name = "";
        public string nation_code = "";
        public string nation_name = "";
        public string service_branch = "";
        public string system_designation = "";
        public uint active_inventory_count;
        public UnitCombatClass combat_class = UnitCombatClass.AutoInfer;
        public EchelonPack echelon;
        public Faction faction;
        public MobilityDomain domain = MobilityDomain.Ground;
        public string sidc = "";
        public float initial_strength = 100f;
        public float max_speed_mps = 8f;
        public float weapon_range_m = 2500f;
        public float sensor_range_m = 3500f;
        public float ammo_stock = 100f;
        public float fuel_stock = 100f;
        public float direct_fire_lethality = 0.08f;
        public int salvo_size;
        public float salvo_p_hit;
        public int intercept_capacity;
        public float intercept_p_kill;
        public float armor_resilience = 1.0f;
        public List<WeaponMountSpec> weapon_mounts = new List<WeaponMountSpec>();
        public MultiSpectralSignatureSpec signature_profile = new MultiSpectralSignatureSpec();
        public string platform_category = "";
        public string hull_or_airframe_class = "";
        public string primary_sensor_suite = "";
        public string loadout_profile = "";
        public float operating_alt_or_depth_m = 0.0f;
        public float min_water_depth_or_draft_m = 0.0f;
        public float acoustic_or_fuel_alt_factor = 0.0f;
        public uint capability_flags = 0;
        public bool is_classified_override = false;
    }

    [Serializable]
    public class EquipmentCatalog
    {
        public string catalog_version = "";
        public string classification = "";
        public List<EquipmentTemplate> templates = new List<EquipmentTemplate>();
    }

    [Serializable]
    public class RedTeamRequest
    {
        public MonteCarloRequest blue_plan = new MonteCarloRequest();
        public uint rollouts_per_counter = 3000;
    }

    [Serializable]
    public class RedTeamCounterResult
    {
        public string counter_id = "";
        public string red_coa_name = "";
        public string red_action_summary = "";
        public float blue_success_probability;
        public float blue_success_drop;
        public float blue_casualty_pct;
        public float mean_escalation;
        public bool most_dangerous;
    }

    [Serializable]
    public class RedTeamResponse
    {
        public string engine_backend = "";
        public uint total_rollouts_evaluated;
        public float elapsed_ms;
        public float baseline_blue_success;
        public float worst_case_blue_success;
        public string most_dangerous_red_coa = "";
        public string blue_counter_mitigation = "";
        public List<RedTeamCounterResult> red_counters = new List<RedTeamCounterResult>();
    }

    [Serializable]
    public class IntentParseRequest
    {
        public string command_text = "";
        public MonteCarloRequest current_request = new MonteCarloRequest();
    }

    [Serializable]
    public class IntentParseResponse
    {
        public List<string> applied_actions = new List<string>();
        public MonteCarloRequest updated_request = new MonteCarloRequest();
    }

    [Serializable]
    public class FragoBranchRequest
    {
        public MonteCarloRequest base_request = new MonteCarloRequest();
        public uint rollout_id;
        public int frame_index;
        public string frago_command_text = "";
    }

    [Serializable]
    public class FragoBranchResponse
    {
        public float branched_at_time_sec;
        public List<string> applied_actions = new List<string>();
        public MonteCarloRequest branched_request = new MonteCarloRequest();
    }

    [Serializable]
    public class CampaignSaveRequest
    {
        public string campaign_name = "";
        public string coa_label = "";
        public MonteCarloRequest request = new MonteCarloRequest();
        public float latest_success_prob;
        public float latest_aar_score;
        public string latest_aar_grade = "";
    }

    [Serializable]
    public class CampaignSummaryRecord
    {
        public long id;
        public string campaign_name = "";
        public string coa_label = "";
        public string scenario_title = "";
        public float latest_success_prob;
        public float latest_aar_score;
        public string latest_aar_grade = "";
        public long created_at_unix;
    }

    [Serializable]
    public class KriegsspielSubmission
    {
        public string room_id = "toc-alpha";
        public Faction faction = Faction.Blue;
        public MonteCarloRequest player_request = new MonteCarloRequest();
    }

    [Serializable]
    public class KriegsspielRoomStatus
    {
        public string room_id = "";
        public bool blue_locked;
        public bool red_locked;
        public bool adjudicated;
        public MonteCarloRequest merged_request = new MonteCarloRequest();
        public MonteCarloResponse latest_result = new MonteCarloResponse();
    }

    [Serializable]
    public class CustomAoGenerateRequest
    {
        public string title = "Custom Malaysia AO";
        public float min_lat_deg = 2.39f;
        public float max_lat_deg = 2.475f;
        public float min_lon_deg = 103.80f;
        public float max_lon_deg = 103.885f;
        public EchelonPack echelon = EchelonPack.Tactical;
    }

    [Serializable]
    public class WhiteCellInjectRequest
    {
        public string room_id = "toc-alpha";
        public string inject_kind = "MONSOON_SQUALL";
        public float severity = 0.85f;
        public float target_x_m;
        public float target_y_m;
        public MonteCarloRequest current_request = new MonteCarloRequest();
    }

    [Serializable]
    public class WhiteCellInjectResponse
    {
        public string announcement = "";
        public MonteCarloRequest updated_request = new MonteCarloRequest();
    }

    [Serializable]
    public class ParetoOptimizeRequest
    {
        public MonteCarloRequest baseline = new MonteCarloRequest();
        public uint rollouts_per_coa = 600;
    }

    [Serializable]
    public class ParetoCoaOption
    {
        public string coa_id = "";
        public string icon = "";
        public string coa_title = "";
        public string tactic_badge = "";
        public string summary = "";
        public float mission_success_probability;
        public float force_preservation_pct;
        public float urban_legitimacy_score;
        public float objective_arrival_p50_sec;
        public uint stars_earned;
        public bool is_pareto_optimal;
        public bool is_ai_recommended;
        public MonteCarloRequest updated_request = new MonteCarloRequest();
    }

    [Serializable]
    public class ParetoOptimizeResponse
    {
        public string engine_backend = "";
        public float elapsed_ms;
        public string recommended_coa_id = "";
        public List<ParetoCoaOption> options = new List<ParetoCoaOption>();
    }

    [Serializable]
    public class DisaggregateRequest
    {
        public MonteCarloRequest current_request = new MonteCarloRequest();
    }

    [Serializable]
    public class DisaggregateResponse
    {
        public int before_unit_count;
        public int after_unit_count;
        public string summary = "";
        public MonteCarloRequest updated_request = new MonteCarloRequest();
    }

    [Serializable]
    public class CareerMissionBest
    {
        public string scenario_id = "";
        public string scenario_title = "";
        public uint best_stars;
        public float best_score;
        public float best_win_prob;
        public uint attempts;
    }

    [Serializable]
    public class CareerProfileResponse
    {
        public uint total_xp;
        public string current_rank_code = "2LT";
        public string current_rank_title = "2LT Platoon Leader";
        public string next_rank_title = "CPT Combat Team Cmdr";
        public uint next_rank_xp = 450;
        public uint total_stars;
        public uint total_missions_completed;
        public List<string> medals = new List<string>();
        public List<CareerMissionBest> mission_records = new List<CareerMissionBest>();
    }

    [Serializable]
    public class PlaybookApplyRequest
    {
        public string play_id = "";
        public MonteCarloRequest current_request = new MonteCarloRequest();
    }

    [Serializable]
    public class PlaybookApplyResponse
    {
        public string play_id = "";
        public string play_title = "";
        public string summary = "";
        public MonteCarloRequest updated_request = new MonteCarloRequest();
    }

    [Serializable]
    public class AdvisorTip
    {
        public string severity = "warn";
        public string icon = "";
        public string message = "";
        public string fix_label = "";
        public string fix_play_id = "";
        public float pos_x_m;
        public float pos_y_m;
    }

    [Serializable]
    public class AdvisorDiagnoseResponse
    {
        public float readiness_pct;
        public string headline = "";
        public List<AdvisorTip> tips = new List<AdvisorTip>();
    }

    [Serializable]
    public class AutomatePlanRequest
    {
        public StaffAutomationConfig staff_automation = new StaffAutomationConfig();
        public MonteCarloRequest current_request = new MonteCarloRequest();
    }

    [Serializable]
    public class StaffCellActionLog
    {
        public string cell_id = "";
        public string cell_title = "";
        public string icon = "";
        public string summary = "";
        public int tasks_added;
    }

    [Serializable]
    public class AutomatePlanResponse
    {
        public string assist_tier_label = "";
        public int active_cells_count;
        public int total_generated_tasks;
        public List<StaffCellActionLog> cell_logs = new List<StaffCellActionLog>();
        public MonteCarloRequest updated_request = new MonteCarloRequest();
    }

    [Serializable]
    public class UpwardSupportRequest
    {
        public string request_id = "";
        public string from_seat_id = "";
        public string to_seat_id = "";
        public Faction faction = Faction.Blue;
        public string request_kind = "ARTILLERY_SMOKE";
        public float target_x_m;
        public float target_y_m;
        public string message = "";
        public string status = "PENDING";
        public string decision_reason = "";
    }

    [Serializable]
    public class MpCreateRoomRequest
    {
        public string room_id = "TOC-842";
        public string network_mode = "SINGLE_PLAYER";
        public bool fow_anti_cheat_enabled = false;
        public MonteCarloRequest initial_request = new MonteCarloRequest();
    }

    [Serializable]
    public class MpClaimSeatRequest
    {
        public string seat_id = "";
        public bool is_human = true;
        public string player_name = "";
        public CommanderBotPersona bot_persona = CommanderBotPersona.StandardRegular;
    }

    [Serializable]
    public class MpSubmitSeatOrdersRequest
    {
        public string seat_id = "";
        public bool lock_ready = true;
        public MonteCarloRequest player_plan_request = new MonteCarloRequest();
    }

    [Serializable]
    public class MpSupportActionRequest
    {
        public string from_seat_id = "";
        public string request_kind = "ARTILLERY_SMOKE";
        public float target_x_m;
        public float target_y_m;
        public string message = "";
    }

    [Serializable]
    public class MpResolveSupportRequest
    {
        public string request_id = "";
        public string resolver_seat_id = "";
        public bool approved = true;
    }

    [Serializable]
    public class MpToggleReadyRequest
    {
        public string seat_id = "";
        public bool ready = true;
    }

    [Serializable]
    public class MpRoomSummary
    {
        public string room_id = "";
        public string network_mode = "";
        public string scenario_title = "";
        public int blue_humans;
        public int red_humans;
        public int ready_humans;
        public int bot_seats;
        public string lobby_status = "WAITING_FOR_PLAYERS";
        public bool fow_anti_cheat_enabled;
        public string lan_join_url = "";
    }

    [Serializable]
    public class CommandTreeRoomState
    {
        public string room_id = "";
        public string network_mode = "SINGLE_PLAYER";
        public bool fow_anti_cheat_enabled;
        public string lan_join_url = "";
        public string wan_ws_url = "";
        public List<CommandSeatSpec> seats = new List<CommandSeatSpec>();
        public List<UpwardSupportRequest> support_requests = new List<UpwardSupportRequest>();
        public int blue_human_count;
        public int red_human_count;
        public int ready_human_count;
        public int bot_seat_count;
        public string lobby_status = "WAITING_FOR_PLAYERS";
        public bool adjudicated;
        public MonteCarloResponse latest_result = new MonteCarloResponse();
        public MonteCarloRequest active_request = new MonteCarloRequest();
    }

    [Serializable]
    public class NationalInventorySummary
    {
        public uint active_personnel;
        public uint reserve_personnel;
        public uint main_battle_tanks;
        public uint ifv_apc_afvs;
        public uint artillery_mlrs;
        public uint combat_aircraft;
        public uint attack_helicopters_uavs;
        public uint air_defense_batteries;
        public uint naval_combatants;
    }

    [Serializable]
    public class OrbatFormationEntry
    {
        public string formation_id = "";
        public string historical_designation = "";
        public CommandEchelonTier echelon_tier = CommandEchelonTier.CompanyPlatoon;
        public string role_tag = "";
        public string template_id = "";
        public List<string> subordinate_elements = new List<string>();
    }

    [Serializable]
    public class NationalDoctrineProfile
    {
        public string doctrine_archetype_id = "combined_arms_standard";
        public string doctrine_codename = "Combined-Arms Standard Doctrine";
        public string preferred_offensive_scheme = "flanking_hook";
        public string preferred_defensive_scheme = "mobile_elastic_counter";
        public float c2_centralization = 0.50f;
        public float shoot_and_scoot_discipline = 0.50f;
        public float c2_hq_decapitation_priority = 0.50f;
        public float counter_battery_priority = 0.50f;
        public float msr_interdiction_priority = 0.50f;
        public float elastic_defense_preference = 0.50f;
        public float emcon_ambush_discipline = 0.50f;
        public float fdc_digital_killchain_speed = 0.50f;
        public float ew_spectrum_intensity = 0.30f;
        public float uas_loitering_saturation = 0.50f;
        public float mine_obstacle_reliance = 0.50f;
        public float sead_air_preconditioning = 0.50f;
        public float concealed_deployment_ratio = 0.50f;
        public float night_thermal_preference = 0.35f;
    }

    [Serializable]
    public class NationalArmedForceProfile
    {
        public string nation_code = "";
        public string display_name = "";
        public string region_group = "";
        public string alliance_or_bloc = "";
        public string doctrine_summary = "";
        public CommanderBotPersona default_bot_persona = CommanderBotPersona.StandardRegular;
        public NationalDoctrineProfile doctrine_profile = new NationalDoctrineProfile();
        public string supreme_command_title = "";
        public string theater_army_title = "";
        public string division_brigade_title = "";
        public string spearhead_company_title = "";
        public string recon_breach_platoon_title = "";
        public NationalInventorySummary inventory = new NationalInventorySummary();
        public List<OrbatFormationEntry> orbat_formations = new List<OrbatFormationEntry>();
    }

    [Serializable]
    public class WorldAtlasSectorSpec
    {
        public string atlas_id = "";
        public string region = "";
        public string title = "";
        public float min_lat;
        public float max_lat;
        public float min_lon;
        public float max_lon;
        public EchelonPack echelon = EchelonPack.Tactical;
        public string blue_nation = "";
        public string red_nation = "";
    }

    [Serializable]
    public class NationalOrbatDatabase
    {
        public string database_version = "0.1.0-alpha";
        public List<NationalArmedForceProfile> nations = new List<NationalArmedForceProfile>();
        public List<WorldAtlasSectorSpec> world_atlas = new List<WorldAtlasSectorSpec>();
    }

    [Serializable]
    public class ApplyNationalOrbatRequest
    {
        public string blue_nation_code = "";
        public string red_nation_code = "";
        public MonteCarloRequest current_request = new MonteCarloRequest();
    }

    [Serializable]
    public class ApplyNationalOrbatResponse
    {
        public string blue_nation_applied = "";
        public string red_nation_applied = "";
        public string summary = "";
        public MonteCarloRequest updated_request = new MonteCarloRequest();
    }

    public enum MissionPosture : byte
    {
        Attack = 0,
        Defend = 1
    }

    public enum PlayerCommandRole : byte
    {
        PlatoonLeader = 0,
        CompanyCommander = 1,
        BrigadeDivisionCommander = 2,
        TheaterArmyCommander = 3,
        ChodPresident = 4
    }

    [Serializable]
    public class BattleSetupRequest
    {
        public string theater_preset_id = "ukraine-donbas";
        public MissionPosture mission_posture = MissionPosture.Attack;
        public PlayerCommandRole command_role = PlayerCommandRole.PlatoonLeader;
        public string blue_nation_code = "UKR";
        public string blue_unit_choice = "auto";
        public string red_nation_code = "RUS";
        public string red_unit_choice = "auto";
        public CommanderBotPersona enemy_bot_persona = CommanderBotPersona.StandardRegular;
        public bool include_friendly_bot_hierarchy = true;
        public string force_ratio_mode = "doctrinal_3_to_1";
        public string engagement_strategy = "auto";
        public string enemy_battle_plan = "auto";
        public string custom_plan_name = "";
    }

    [Serializable]
    public class BattleSetupResponse
    {
        public string summary = "";
        public string player_seat_id = "";
        public string player_role_title = "";
        public List<string> player_unit_ids = new List<string>();
        public string enemy_doctrine_brief = "";
        public MonteCarloRequest configured_request = new MonteCarloRequest();
    }

    public enum WarGameLifecycleStatus : byte
    {
        Staging = 0,
        Running = 1,
        Paused = 2,
        Completed = 3
    }

    [Serializable]
    public class CreateLiveGameRequest
    {
        public string game_id = "WAR-LIVE";
        public string network_mode = "SINGLE_PLAYER";
        public bool fow_anti_cheat_enabled;
        public float speed_multiplier = 1.0f;
        public bool realtime_clock_mode = true;
        public MonteCarloRequest initial_request = new MonteCarloRequest();
    }

    [Serializable]
    public class ControlLiveGameRequest
    {
        public string action = "LAUNCH";
        public float speed_multiplier = 1.0f;
    }

    [Serializable]
    public class LiveOrderSubmission
    {
        public string seat_id = "";
        public string actor_name = "Commander";
        public string order_kind = "MOVE_ATTACK";
        public string unit_id = "";
        public string target_unit_id = "";
        public float target_x_m;
        public float target_y_m;
        public string playbook_id = "";
        public string frago_text = "";
        public string posture_key = "";
        public StaffAutomationConfig staff_automation = new StaffAutomationConfig();
        public string decision_id = "";
        public string option_id = "";
        public float execution_delay_sec = 0.0f;
        public string roe_posture = "";
        public string approach_geometry = "";
        public bool coordinate_smoke = false;
    }

    [Serializable]
    public class LiveOrderJournalEntry
    {
        public ulong seq_no;
        public string game_id = "";
        public string seat_id = "";
        public string actor_name = "";
        public float submitted_sim_sec;
        public float effective_sim_sec;
        public string order_kind = "";
        public string unit_id = "";
        public float target_x_m;
        public float target_y_m;
        public string summary = "";
        public long created_at_unix;
    }

    [Serializable]
    public class LiveBattleAarReport
    {
        public string verdict = "";
        public string headline = "";
        public string outcome_summary = "";
        public float overall_score;
        public string letter_grade = "";
        public byte stars_earned;
        public float duration_sim_sec;
        public string duration_label = "";
        public float friendly_survival_pct;
        public float friendly_casualties_pct;
        public float enemy_neutralized_pct;
        public float force_exchange_ratio;
        public bool objective_secured;
        public string objective_control_label = "";
        public bool deadline_met;
        public string deadline_status_label = "";
        public float avg_ammo_remaining_pct;
        public float avg_fuel_remaining_pct;
        public float avg_fatigue_pct;
        public uint enemy_contacts_discovered;
        public uint total_enemy_units;
        public ulong orders_issued_count;
        public byte reinforcements_called;
        public List<DoctrinalPrincipleScore> principle_scores = new List<DoctrinalPrincipleScore>();
        public List<string> key_highlights = new List<string>();
        public string primary_lesson_learned = "";
        public string battle_plan_name = "";
        public string plan_origin = "TEMPLATE";
        public string plan_synopsis = "";
        public string enemy_plan_name = "";
        public string enemy_difficulty_label = "";
        public byte enemy_difficulty_tier;
        public float difficulty_multiplier = 1.0f;
        public uint leadership_points;
    }

    [Serializable]
    public class LiveDecisionFeedItem
    {
        public string dp_id = "";
        public string phase_name = "";
        public float triggered_sim_sec;
        public string title = "";
        public string tactical_dilemma = "";
        public string reporting_unit_id = "";
        public string reporting_callsign = "";
        public float target_x_m;
        public float target_y_m;
        public bool has_expiry = true;
        public float remaining_real_sec;
        public float progress_pct;
        public List<DecisionOptionSpec> options = new List<DecisionOptionSpec>();
        public string resolution_state = "PENDING";
        public string selected_option_id = "";
        public string resolution_summary = "";
        public float resolved_sim_sec;
    }

    [Serializable]
    public class LeadershipScoreEntry
    {
        public long id;
        public string game_id = "";
        public string commander_name = "";
        public string rank_role = "";
        public string scenario_id = "";
        public string scenario_title = "";
        public string blue_nation_code = "";
        public string red_nation_code = "";
        public string battle_plan_name = "";
        public string plan_origin = "TEMPLATE";
        public string plan_synopsis = "";
        public string enemy_plan_name = "";
        public string enemy_difficulty_label = "MODERATE";
        public byte enemy_difficulty_tier = 2;
        public float difficulty_multiplier = 0.95f;
        public string verdict = "VICTORY";
        public float raw_battle_score;
        public uint leadership_points;
        public float friendly_survival_pct;
        public float enemy_neutralized_pct;
        public string duration_label = "";
        public long created_at_unix;
    }

    [Serializable]
    public class LeadershipScoreSubmitRequest
    {
        public string game_id = "";
        public string commander_name = "";
        public string rank_role = "";
        public string scenario_id = "";
        public string scenario_title = "";
        public string blue_nation_code = "";
        public string red_nation_code = "";
        public string battle_plan_name = "";
        public string plan_origin = "TEMPLATE";
        public string plan_synopsis = "";
        public string enemy_plan_name = "";
        public string enemy_difficulty_label = "MODERATE";
        public byte enemy_difficulty_tier = 2;
        public float difficulty_multiplier = 0.95f;
        public string verdict = "VICTORY";
        public float raw_battle_score;
        public uint leadership_points;
        public float friendly_survival_pct;
        public float enemy_neutralized_pct;
        public string duration_label = "";
    }

    [Serializable]
    public class LeadershipScoreboardResponse
    {
        public List<LeadershipScoreEntry> entries = new List<LeadershipScoreEntry>();
    }

    [Serializable]
    public class LiveWarGameTickFrame
    {
        public string game_id = "";
        public string network_mode = "";
        public WarGameLifecycleStatus status = WarGameLifecycleStatus.Staging;
        public float sim_time_sec;
        public float total_horizon_sec;
        public float speed_multiplier = 1.0f;
        public ulong last_seq_no;
        public float blue_strength_pct;
        public float red_strength_pct;
        public float rolling_win_probability;
        public bool mission_succeeded;
        public string status_banner = "";
        public DecisionPointSpec active_decision_point;
        public float active_dp_remaining_real_sec;
        public float active_dp_progress_pct;
        public List<LiveDecisionFeedItem> decision_feed = new List<LiveDecisionFeedItem>();
        public float consolidation_deadline_sec;
        public bool enemy_consolidated;
        public string outcome_verdict = "";
        public string outcome_reason = "";
        public LiveBattleAarReport after_action_review;
        public List<UnitPoseSample> units = new List<UnitPoseSample>();
        public List<string> recent_events = new List<string>();
    }

    // =========================================================================
    // v10.2 Hierarchical 3-Tier Battle Plans Library
    // =========================================================================

    [Serializable]
    public class RankedBattlePlanTemplate
    {
        public byte rank;
        public string template_id = "";
        public string plan_name = "";
        public string codename = "";
        public float expected_success_rate;
        public float expected_friendly_loss_pct;
        public string expected_tempo_badge = "";
        public string why_it_works = "";
        public List<string> capability_tags = new List<string>();
        public PlayerCommandRole recommended_role = PlayerCommandRole.BrigadeDivisionCommander;
    }

    [Serializable]
    public class EnemyDispositionPermutation
    {
        public string permutation_id = "";
        public string enemy_size_badge = "";
        public string enemy_disposition_title = "";
        public string g2_disposition_brief = "";
        public MissionPosture mission_posture = MissionPosture.Attack;
        public string force_ratio_mode = "doctrinal_3_to_1";
        public CommanderBotPersona enemy_bot_persona = CommanderBotPersona.CautiousMethodical;
        public string enemy_battle_plan = "";
        public string enemy_difficulty_label = "HIGH";
        public float difficulty_multiplier = 1.15f;
        public List<RankedBattlePlanTemplate> ranked_plans = new List<RankedBattlePlanTemplate>();
    }

    [Serializable]
    public class LibraryBattleCampaign
    {
        public string battle_id = "";
        public string icon = "";
        public string title = "";
        public string strategic_ao_name = "";
        public string strategic_significance = "";
        public string region_group = "";
        public string theater_preset_id = "";
        public string blue_nation_code = "";
        public string blue_team_label = "";
        public string red_nation_code = "";
        public string red_team_label = "";
        public PlayerCommandRole default_command_role = PlayerCommandRole.TheaterArmyCommander;
        public List<EnemyDispositionPermutation> enemy_permutations = new List<EnemyDispositionPermutation>();
    }

    [Serializable]
    public class BattlePlansLibraryResponse
    {
        public string library_version = "0.1.0-alpha";
        public List<LibraryBattleCampaign> battles = new List<LibraryBattleCampaign>();
    }

    [Serializable]
    public class TtsBriefingRequest
    {
        public string text = "";
        public string voice_profile = "saf_cmdr";
        public uint rate_wpm = 182;
    }

    [Serializable]
    public class BriefingWordTimestamp
    {
        public float t;
        public float d;
        public string w = "";
        public float stress = 0.5f;
    }

    [Serializable]
    public class BriefingVisemeKeyframe
    {
        public float t;
        public string v = "rest";
        public float w;
    }

    [Serializable]
    public class BriefingMediaResponse
    {
        public string audio_base64 = "";
        public string audio_mime = "audio/mpeg";
        public float duration_sec;
        public string engine = "";
        public List<BriefingWordTimestamp> words = new List<BriefingWordTimestamp>();
        public List<BriefingVisemeKeyframe> visemes = new List<BriefingVisemeKeyframe>();
    }

    [Serializable]
    public class DoctrinalSopEntry
    {
        public string sop_id = "";
        public string category = "";
        public string title = "";
        public string echelon_applicability = "";
        public string trigger_condition = "";
        public string engagement_norm = "";
        public float base_activation_prob = 0.55f;
        public float[] persona_weights = new float[5];
    }

    [Serializable]
    public class DoctrinalSopCatalog
    {
        public string catalog_version = "0.1.0-alpha";
        public List<DoctrinalSopEntry> sops = new List<DoctrinalSopEntry>();
    }

    [Serializable]
    public class FileBattlePlanRequest
    {
        public string game_id = "WAR-LIVE";
        public string commander_name = "Commander";
        public string network_mode = "SINGLE_PLAYER";
        public bool fow_anti_cheat_enabled = true;
        public float speed_multiplier = 4.0f;
        public bool realtime_clock_mode = true;
        public bool lock_deterministic_seed = false;
        public MonteCarloRequest battle_plan_request = new MonteCarloRequest();
    }

    [Serializable]
    public class LiveWarGameFullState
    {
        public LiveWarGameTickFrame tick = new LiveWarGameTickFrame();
        public MonteCarloRequest active_request = new MonteCarloRequest();
        public MonteCarloResponse latest_forecast;
        public List<LiveOrderJournalEntry> order_journal = new List<LiveOrderJournalEntry>();
    }

    [Serializable]
    public class DraftBattlePlanSaveRequest
    {
        public long draft_id;
        public string draft_name = "";
        public string commander_name = "Commander";
        public string theater_id = "";
        public string blue_nation_code = "SGP";
        public string red_nation_code = "MYS";
        public string notes = "";
        public MonteCarloRequest draft_request = new MonteCarloRequest();
    }

    [Serializable]
    public class DraftBattlePlanSummary
    {
        public long draft_id;
        public string draft_name = "";
        public string commander_name = "";
        public string theater_id = "";
        public string scenario_title = "";
        public string blue_nation_code = "";
        public string red_nation_code = "";
        public string plan_origin = "MODIFIED_TEMPLATE";
        public string coa_name = "";
        public string notes = "";
        public long updated_at_unix;
    }

    [Serializable]
    public class DraftBattlePlanFullRecord
    {
        public DraftBattlePlanSummary summary = new DraftBattlePlanSummary();
        public MonteCarloRequest draft_request = new MonteCarloRequest();
    }

    [Serializable]
    public class PlanSimulationStressConfig
    {
        public bool include_library_dispositions = true;
        public float enemy_force_ratio_mult = 1.0f;
        public bool force_monsoon_squall = false;
        public bool force_ew_blackout = false;
        public bool force_bridge_demolition = false;
        public List<string> enabled_coa_codes = new List<string>();
    }

    [Serializable]
    public class PlanFactorAttributionItem
    {
        public string subject_id = "";
        public string subject_label = "";
        public string category = "UNIT";
        public float failure_attribution_pct;
        public string stress_driver = "";
        public string mitigation_hint = "";
    }

    [Serializable]
    public class PlanSimulationMatrixRequest
    {
        public MonteCarloRequest battle_plan_request = new MonteCarloRequest();
        public uint rollouts_per_enemy_coa = 1000;
        public bool prefer_gpu = true;
        public PlanSimulationStressConfig stress_config = new PlanSimulationStressConfig();
    }

    [Serializable]
    public class EnemyCoaPermutationResult
    {
        public int coa_index;
        public string enemy_coa_id = "";
        public string enemy_coa_code = "";
        public string enemy_coa_title = "";
        public string enemy_doctrine_tag = "";
        public string enemy_disposition_summary = "";
        public string enemy_force_ratio_label = "";
        public string spatial_axis_label = "";
        public byte difficulty_tier = 3;
        public uint rollouts_executed;
        public float win_probability;
        public float delta_vs_mlcoa;
        public float friendly_survival_p10_pct;
        public float friendly_survival_p50_pct;
        public float friendly_survival_p90_pct;
        public float enemy_neutralized_p50_pct;
        public float supply_integrity_pct;
        public float arrival_p50_sec;
        public float arrival_p90_sec;
        public bool beats_consolidation_deadline;
        public string robustness_status = "CONTESTED";
        public bool most_dangerous_coa;
        public string key_nuance_headline = "";
        public List<OutcomeClusterBranch> outcome_branches = new List<OutcomeClusterBranch>();
        public List<QuantileBandPoint> timeline_fan_chart = new List<QuantileBandPoint>();
        public string primary_bottleneck = "";
        public List<string> causal_findings = new List<string>();
        public string recommended_fix = "";
        public List<DoctrinalPrincipleScore> principle_scores = new List<DoctrinalPrincipleScore>();
        public List<PlanFactorAttributionItem> unit_phase_attributions = new List<PlanFactorAttributionItem>();
    }

    [Serializable]
    public class PlanSimulationMatrixResponse
    {
        public string engine_backend = "";
        public string plan_name = "";
        public string scenario_title = "";
        public uint total_permutations_tested;
        public uint total_simulations_executed;
        public float elapsed_ms;
        public float overall_expected_win_probability;
        public float worst_case_win_probability;
        public float best_case_win_probability;
        public string worst_case_enemy_coa_title = "";
        public float mean_friendly_survival_p50_pct;
        public float overall_robustness_score;
        public string overall_robustness_grade = "B";
        public string executive_verdict = "";
        public List<string> cross_coa_nuances = new List<string>();
        public List<PlanFactorAttributionItem> top_failure_attributions = new List<PlanFactorAttributionItem>();
        public List<EnemyCoaPermutationResult> enemy_coa_results = new List<EnemyCoaPermutationResult>();
    }

    [Serializable]
    public class AdversarialRedTeamRequest
    {
        public MonteCarloRequest battle_plan_request = new MonteCarloRequest();
        public uint generations = 3;
        public uint population_per_generation = 6;
        public uint rollouts_per_candidate = 256;
        public bool prefer_gpu = true;
    }

    [Serializable]
    public class AdversarialGenerationSample
    {
        public uint generation;
        public uint candidates_evaluated;
        public string best_enemy_mutation_id = "";
        public string best_enemy_coa_title = "";
        public float lowest_blue_win_probability;
        public float highest_blue_casualty_pct;
    }

    [Serializable]
    public class DiscoveredBlackSwanCoa
    {
        public string candidate_id = "";
        public uint generation_discovered;
        public string title = "";
        public string mutation_archetype = "";
        public string tactical_mechanism = "";
        public float trigger_timing_sec;
        public string target_focus_label = "";
        public float blue_win_probability;
        public float win_probability_drop;
        public float blue_casualty_p50_pct;
        public string primary_failure_driver = "";
        public string recommended_commander_counter = "";
    }

    [Serializable]
    public class AdversarialRedTeamResponse
    {
        public string engine_backend = "";
        public uint generations_executed;
        public uint total_candidates_evaluated;
        public uint total_rollouts_executed;
        public float elapsed_ms;
        public float baseline_win_probability;
        public float black_swan_win_probability;
        public float max_vulnerability_drop;
        public string robustness_verdict = "";
        public DiscoveredBlackSwanCoa discovered_black_swan = new DiscoveredBlackSwanCoa();
        public List<DiscoveredBlackSwanCoa> top_vulnerabilities = new List<DiscoveredBlackSwanCoa>();
        public List<AdversarialGenerationSample> evolution_trace = new List<AdversarialGenerationSample>();
        public MonteCarloRequest worst_case_mutated_request = new MonteCarloRequest();
    }

    [Serializable]
    public class TrainingCourseModuleSpec
    {
        public string module_id = "";
        public string course_code = "";
        public string title = "";
        public string target_audience = "";
        public List<string> learning_objectives = new List<string>();
        public string theater_preset_id = "";
        public MissionPosture mission_posture = MissionPosture.Attack;
        public PlayerCommandRole command_role = PlayerCommandRole.CompanyCommander;
        public string blue_nation_code = "SGP";
        public string red_nation_code = "MYS";
        public string recommended_strategy_hint = "";
        public ulong exam_seed = 20261214;
        public bool allow_ai_staff_assist = true;
        public float min_expected_win_prob = 0.68f;
        public float min_mdcoa_win_prob = 0.52f;
        public float max_casualty_ceiling_pct = 30.0f;
        public float min_doctrinal_rubric_score = 70.0f;
    }

    [Serializable]
    public class TrainingEvaluationRequest
    {
        public string module_id = "csc_m1_urban_causeway_breach";
        public string student_name = "CPT Student";
        public string syndicate_group = "Syndicate Alpha";
        public MonteCarloRequest submitted_plan_request = new MonteCarloRequest();
        public uint rollouts_per_coa = 256;
        public bool prefer_gpu = true;
    }

    [Serializable]
    public class TrainingSubmissionGradeRecord
    {
        public long submission_id;
        public string module_id = "";
        public string course_code = "";
        public string student_name = "";
        public string syndicate_group = "";
        public string plan_name = "";
        public string plan_origin = "";
        public bool ai_staff_used;
        public string qualification_status = "";
        public float overall_ds_score;
        public float expected_win_probability;
        public float worst_case_mdcoa_win_probability;
        public float mean_casualty_pct;
        public float doctrinal_rubric_mean;
        public bool passed_win_gate;
        public bool passed_mdcoa_gate;
        public bool passed_casualty_gate;
        public bool passed_doctrine_gate;
        public bool passed_ai_assist_rule;
        public string ds_instructor_critique = "";
        public List<string> remedial_coaching_steps = new List<string>();
        public List<DoctrinalPrincipleScore> principle_scores = new List<DoctrinalPrincipleScore>();
        public long submitted_at_unix;
    }

    [Serializable]
    public class MapexCoaCandidateInput
    {
        public string coa_id = "";
        public string coa_label = "";
        public MonteCarloRequest request = new MonteCarloRequest();
    }

    [Serializable]
    public class MapexEvaluationWeights
    {
        public float weight_expected_win = 0.28f;
        public float weight_mdcoa_resilience = 0.26f;
        public float weight_force_preservation = 0.18f;
        public float weight_tempo_deadline = 0.12f;
        public float weight_sustainment_margin = 0.08f;
        public float weight_doctrinal_sync = 0.08f;
    }

    [Serializable]
    public class MapexCompareCoasRequest
    {
        public string exercise_title = "MAPEX MDMP Step 5 — Multi-COA Comparison";
        public List<MapexCoaCandidateInput> friendly_coas = new List<MapexCoaCandidateInput>();
        public uint rollouts_per_matchup = 200;
        public bool prefer_gpu = true;
        public PlanSimulationStressConfig stress_config = new PlanSimulationStressConfig();
        public MapexEvaluationWeights weights = new MapexEvaluationWeights();
    }

    [Serializable]
    public class MapexCoaScoreRow
    {
        public string coa_id = "";
        public string coa_label = "";
        public uint rank;
        public float weighted_mdmp_score;
        public float expected_win_probability;
        public float worst_case_mdcoa_win_probability;
        public string worst_case_enemy_coa_code = "";
        public float best_case_win_probability;
        public float friendly_survival_p50_pct;
        public float friendly_survival_p10_pct;
        public float arrival_p50_sec;
        public float deadline_margin_sec;
        public float sustainment_endurance_pct;
        public float doctrinal_sync_score;
        public string robustness_grade = "";
        public List<float> payoff_vs_enemy_coas = new List<float>();
        public string key_strength = "";
        public string key_risk = "";
    }

    [Serializable]
    public class MapexCompareCoasResponse
    {
        public string engine_backend = "";
        public string exercise_title = "";
        public uint friendly_coa_count;
        public List<string> enemy_coa_headers = new List<string>();
        public uint total_matchups_evaluated;
        public uint total_rollouts_executed;
        public float elapsed_ms;
        public string recommended_coa_id = "";
        public string recommended_coa_label = "";
        public string maximin_hedge_coa_id = "";
        public string maximin_hedge_coa_label = "";
        public string commander_decision_brief = "";
        public string markdown_decision_dossier = "";
        public List<MapexCoaScoreRow> ranked_coas = new List<MapexCoaScoreRow>();
    }

    // =========================================================================
    // MODEL-ASSISTED OCOKA TERRAIN SITING, A* ROUTING & ECHELON DIRECTIVES
    // =========================================================================

    [Serializable]
    public class UnitSitingRecommendationRequest
    {
        public ScenarioSpec scenario = new ScenarioSpec();
        public string unit_id = "";
        public string siting_role = "auto";
        public float search_radius_m = 0.0f;
        public int top_k = 3;
        public bool compute_route_from_current = true;
    }

    [Serializable]
    public class TerrainSuitabilityCellSample
    {
        public float pos_x_m;
        public float pos_y_m;
        public float score_pct;
    }

    [Serializable]
    public class SitingCandidatePin
    {
        public uint rank;
        public float pos_x_m;
        public float pos_y_m;
        public float elevation_m;
        public float suitability_score_pct;
        public bool los_to_objective_clear;
        public bool enemy_direct_fire_masked;
        public float range_to_objective_m;
        public float weapon_envelope_utilization_pct;
        public float mobility_factor;
        public string terrain_badge = "";
        public string ocoka_rationale = "";
        public List<float> route_waypoints_x_m = new List<float>();
        public List<float> route_waypoints_y_m = new List<float>();
    }

    [Serializable]
    public class UnitSitingRecommendationResponse
    {
        public string unit_id = "";
        public string unit_callsign = "";
        public string resolved_siting_role = "";
        public string role_display_label = "";
        public List<SitingCandidatePin> candidates = new List<SitingCandidatePin>();
        public List<TerrainSuitabilityCellSample> heatmap_samples = new List<TerrainSuitabilityCellSample>();
    }

    [Serializable]
    public class FormationAutoSiteRequest
    {
        public MonteCarloRequest current_request = new MonteCarloRequest();
        public float sector_radius_m = 0.0f;
        public bool reposition_initial_deployment = true;
        public bool optimize_battle_positions_and_routes = true;
    }

    [Serializable]
    public class UnitAutoSiteAssignmentLog
    {
        public string unit_id = "";
        public string callsign = "";
        public string resolved_siting_role = "";
        public float deployed_x_m;
        public float deployed_y_m;
        public float battle_pos_x_m;
        public float battle_pos_y_m;
        public float suitability_score_pct;
        public string terrain_badge = "";
        public string ocoka_rationale = "";
    }

    [Serializable]
    public class FormationAutoSiteResponse
    {
        public uint sited_unit_count;
        public float mean_suitability_pct;
        public float deconfliction_min_spacing_m;
        public List<UnitAutoSiteAssignmentLog> assignments = new List<UnitAutoSiteAssignmentLog>();
        public MonteCarloRequest updated_request = new MonteCarloRequest();
    }

    [Serializable]
    public class EchelonCampaignDirectiveRequest
    {
        public PlayerCommandRole command_role = PlayerCommandRole.ChodPresident;
        public string campaign_scheme = "coastal_left_hook";
        public float air_sead_aewc_priority = 0.85f;
        public float maritime_asw_denial_priority = 0.80f;
        public float cyber_ew_pre_h_intensity = 0.80f;
        public float fires_precision_prep_intensity = 0.85f;
        public float reserve_release_phase_hours = 3.0f;
        public string roe_posture = "surgical_low_collateral";
        public bool auto_site_all_echelons = true;
        public MonteCarloRequest current_request = new MonteCarloRequest();
    }

    [Serializable]
    public class EchelonCampaignDirectiveResponse
    {
        public string command_role_label = "";
        public string campaign_scheme_label = "";
        public uint total_tasks_compiled;
        public float mean_terrain_suitability_pct;
        public List<string> subordinate_directives = new List<string>();
        public List<UnitAutoSiteAssignmentLog> assignments = new List<UnitAutoSiteAssignmentLog>();
        public MonteCarloRequest updated_request = new MonteCarloRequest();
    }
}
