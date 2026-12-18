using Ordinal.SandTable;
using UnityEngine;
using UnityEngine.InputSystem;

namespace Ordinal.XR
{
    /// <summary>
    /// Meta Quest 3 OpenXR Two-Handed "Overseeing Giant" World-in-Miniature controller.
    /// Allows the commander to pinch/grip with both hands (or controllers) to continuously scale
    /// the battlefield from a 1.2m conference-room hologram up to a 6.0m room-scale war-room floor,
    /// rotate/pan around chokepoints, or drop instantly into 1:1 soldier's-eye LOS view.
    /// </summary>
    public sealed class GiantTabletopInteractionRig : MonoBehaviour
    {
        [Header("Sand Table Target")]
        [SerializeField] private HolographicSandTable sandTable;
        [SerializeField] private Transform leftHandTransform;
        [SerializeField] private Transform rightHandTransform;

        [Header("OpenXR Grip / Pinch Actions")]
        [SerializeField] private InputActionProperty leftGripAction;
        [SerializeField] private InputActionProperty rightGripAction;

        [Header("Giant Scale Bounds")]
        [SerializeField] private float minTableMultiplier = 0.65f; // Compact desk briefing (~0.8m)
        [SerializeField] private float maxGiantFloorMultiplier = 4.8f; // 6.0m room-scale "Overseeing Giant" floor!

        private bool _isTwoHandScaling;
        private float _initialHandDistance;
        private Vector3 _initialTableScale;
        private float _initialHandYawDeg;
        private float _initialTableYawDeg;

        private bool _isSingleHandPanning;
        private Vector3 _lastPanHandPos;

        private void OnEnable()
        {
            leftGripAction.action?.Enable();
            rightGripAction.action?.Enable();
        }

        private void Update()
        {
            if (sandTable == null || sandTable.PerspectiveMode == SpatialPerspectiveMode.GroundEyeLevel1To1)
            {
                return;
            }

            if (leftHandTransform == null || rightHandTransform == null)
            {
                return;
            }

            bool leftHeld = (leftGripAction.action?.ReadValue<float>() ?? 0f) > 0.5f;
            bool rightHeld = (rightGripAction.action?.ReadValue<float>() ?? 0f) > 0.5f;

            if (leftHeld && rightHeld)
            {
                _isSingleHandPanning = false;
                Vector3 delta = rightHandTransform.position - leftHandTransform.position;
                float dist = Mathf.Max(0.05f, delta.magnitude);
                float yaw = Mathf.Atan2(delta.x, delta.z) * Mathf.Rad2Deg;

                if (!_isTwoHandScaling)
                {
                    _isTwoHandScaling = true;
                    _initialHandDistance = dist;
                    _initialTableScale = sandTable.transform.localScale;
                    _initialHandYawDeg = yaw;
                    _initialTableYawDeg = sandTable.transform.eulerAngles.y;
                }
                else
                {
                    float ratio = dist / _initialHandDistance;
                    float clamped = Mathf.Clamp(_initialTableScale.x * ratio, minTableMultiplier, maxGiantFloorMultiplier);
                    sandTable.transform.localScale = Vector3.one * clamped;

                    float yawDelta = Mathf.DeltaAngle(_initialHandYawDeg, yaw);
                    Vector3 euler = sandTable.transform.eulerAngles;
                    euler.y = _initialTableYawDeg + yawDelta;
                    sandTable.transform.eulerAngles = euler;
                }
            }
            else if (leftHeld || rightHeld)
            {
                _isTwoHandScaling = false;
                Transform activeHand = rightHeld ? rightHandTransform : leftHandTransform;
                if (!_isSingleHandPanning)
                {
                    _isSingleHandPanning = true;
                    _lastPanHandPos = activeHand.position;
                }
                else
                {
                    Vector3 move = activeHand.position - _lastPanHandPos;
                    move.y = 0f; // Keep holographic table level with real conference table / floor
                    sandTable.transform.position += move;
                    _lastPanHandPos = activeHand.position;
                }
            }
            else
            {
                _isTwoHandScaling = false;
                _isSingleHandPanning = false;
            }
        }
    }
}
