/**
 * Optional angle-driven procedural stick actor with forward kinematics and named prop anchors.
 * Zero React or DOM-only dependencies.
 */

import type { RigAnchorName } from './schema';

export interface RigJointAngles {
  torsoLean: number;
  headTilt: number;
  shoulderL: number;
  elbowL: number;
  shoulderR: number;
  elbowR: number;
  hipL: number;
  kneeL: number;
  hipR: number;
  kneeR: number;
  squashY: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface AnchorTransform {
  x: number;
  y: number;
  angle: number;
}

export interface SolvedRig {
  hip: Point2D;
  chest: Point2D;
  neck: Point2D;
  headCenter: Point2D;
  headRadius: number;
  headAngle: number;
  shoulderL: Point2D;
  elbowL: Point2D;
  handL: Point2D;
  shoulderR: Point2D;
  elbowR: Point2D;
  handR: Point2D;
  kneeL: Point2D;
  footL: Point2D;
  kneeR: Point2D;
  footR: Point2D;
  anchors: Record<RigAnchorName, AnchorTransform>;
}

function advance(origin: Point2D, length: number, angleRad: number): Point2D {
  return {
    x: origin.x + Math.sin(angleRad) * length,
    y: origin.y + Math.cos(angleRad) * length,
  };
}

/**
 * Solves forward kinematics for the stick actor in local rig coordinates,
 * where (0, 0) is the ground contact point below the hips.
 * Angles are in radians relative to straight down (limbs) or straight up (torso/head).
 */
export function solveStickRig(pose: RigJointAngles, scale = 1): SolvedRig {
  const s = Math.max(0.1, scale);
  const squash = Math.max(0.75, Math.min(1.25, pose.squashY || 1));

  const upperLegLen = 58 * s * squash;
  const lowerLegLen = 56 * s * squash;
  const torsoLen = 86 * s * squash;
  const neckLen = 18 * s;
  const headRadius = 26 * s;
  const upperArmLen = 48 * s;
  const foreArmLen = 46 * s;
  const shoulderOffset = 14 * s;

  // Approximate hip elevation so feet rest near y = 0 in neutral stance
  const hip: Point2D = {
    x: 0,
    y: -(upperLegLen + lowerLegLen) * 0.94,
  };

  // Torso points upward (-Y), tilted by torsoLean
  const chest: Point2D = {
    x: hip.x + Math.sin(pose.torsoLean) * (torsoLen * 0.72),
    y: hip.y - Math.cos(pose.torsoLean) * (torsoLen * 0.72),
  };

  const neck: Point2D = {
    x: hip.x + Math.sin(pose.torsoLean) * torsoLen,
    y: hip.y - Math.cos(pose.torsoLean) * torsoLen,
  };

  const headAngle = pose.torsoLean + pose.headTilt;
  const headCenter: Point2D = {
    x: neck.x + Math.sin(headAngle) * (neckLen + headRadius),
    y: neck.y - Math.cos(headAngle) * (neckLen + headRadius),
  };

  const headTop: Point2D = {
    x: headCenter.x + Math.sin(headAngle) * (headRadius + 10 * s),
    y: headCenter.y - Math.cos(headAngle) * (headRadius + 10 * s),
  };

  // Slight shoulder separation perpendicular to torso axis
  const perpX = Math.cos(pose.torsoLean);
  const perpY = Math.sin(pose.torsoLean);

  const shoulderL: Point2D = {
    x: neck.x - perpX * shoulderOffset,
    y: neck.y - perpY * shoulderOffset,
  };
  const shoulderR: Point2D = {
    x: neck.x + perpX * shoulderOffset,
    y: neck.y + perpY * shoulderOffset,
  };

  // Arms: angle 0 = straight down (+Y), positive = clockwise (to viewer's left), negative = right
  const absShoulderL = pose.torsoLean + pose.shoulderL;
  const elbowL = advance(shoulderL, upperArmLen, absShoulderL);
  const absElbowL = absShoulderL + pose.elbowL;
  const handL = advance(elbowL, foreArmLen, absElbowL);

  const absShoulderR = pose.torsoLean + pose.shoulderR;
  const elbowR = advance(shoulderR, upperArmLen, absShoulderR);
  const absElbowR = absShoulderR + pose.elbowR;
  const handR = advance(elbowR, foreArmLen, absElbowR);

  // Legs
  const hipLOrigin: Point2D = { x: hip.x - 9 * s, y: hip.y };
  const hipROrigin: Point2D = { x: hip.x + 9 * s, y: hip.y };

  const kneeL = advance(hipLOrigin, upperLegLen, pose.hipL);
  const absKneeL = pose.hipL + pose.kneeL;
  const footL = advance(kneeL, lowerLegLen, absKneeL);

  const kneeR = advance(hipROrigin, upperLegLen, pose.hipR);
  const absKneeR = pose.hipR + pose.kneeR;
  const footR = advance(kneeR, lowerLegLen, absKneeR);

  const anchors: Record<RigAnchorName, AnchorTransform> = {
    handL: { x: handL.x, y: handL.y, angle: absElbowL },
    handR: { x: handR.x, y: handR.y, angle: absElbowR },
    headTop: { x: headTop.x, y: headTop.y, angle: headAngle },
    chest: { x: chest.x, y: chest.y, angle: pose.torsoLean },
    footL: { x: footL.x, y: footL.y, angle: absKneeL },
    footR: { x: footR.x, y: footR.y, angle: absKneeR },
  };

  return {
    hip,
    chest,
    neck,
    headCenter,
    headRadius,
    headAngle,
    shoulderL,
    elbowL,
    handL,
    shoulderR,
    elbowR,
    handR,
    kneeL,
    footL,
    kneeR,
    footR,
    anchors,
  };
}
