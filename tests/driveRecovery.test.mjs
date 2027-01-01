import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const TEMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bansify-drive-test-"));

async function loadTsModule(entryRelPath) {
  const entry = path.join(ROOT_DIR, entryRelPath);
  const outFile = path.join(TEMP_DIR, `${path.basename(entryRelPath, ".ts")}.mjs`);
  await build({
    entryPoints: [entry],
    bundle: true,
    outfile: outFile,
    format: "esm",
    platform: "node",
    target: "node22",
  });
  return import(pathToFileURL(outFile).href);
}

describe("Deleted Telegram Group Detection & Automatic Recovery Suite", async () => {
  after(() => {
    fs.rmSync(TEMP_DIR, { recursive: true, force: true });
  });
  const errorsMod = await loadTsModule("src/lib/driveErrors.ts");
  const radarMod = await loadTsModule("src/lib/radar.ts");
  const uploaderMod = await loadTsModule("src/lib/uploader.ts");
  const clientMod = await loadTsModule("src/lib/client.ts");
  const recoveryMod = await loadTsModule("src/lib/driveRecovery.ts");

  test("driveErrors classifies deleted group, deleted topic, and transient network errors", () => {
    for (const code of [
      "CHANNEL_INVALID",
      "CHANNEL_PRIVATE",
      "CHAT_WRITE_FORBIDDEN",
      "PEER_ID_INVALID",
      "CHAT_ID_INVALID",
      "USER_BANNED_IN_CHANNEL",
    ]) {
      assert.equal(errorsMod.isDriveGroupMissingError({ errorMessage: code }), true, code);
      assert.equal(errorsMod.isDriveGroupMissingError(new Error(`400 ${code}`)), true, code);
    }
    assert.equal(errorsMod.isDriveGroupMissingError(new Error("MtPeerNotFoundError: Peer -100999 not found")), false);
    assert.equal(errorsMod.isTopicMissingError({ errorMessage: "TOPIC_DELETED" }), true);
    assert.equal(errorsMod.isTopicMissingError({ errorMessage: "REPLY_MESSAGE_ID_INVALID" }), true);
    assert.equal(errorsMod.isDriveGroupMissingError({ errorMessage: "FLOOD_WAIT_15" }), false);
    assert.equal(errorsMod.isDriveGroupMissingError(new Error("Network timeout")), false);
    assert.equal(errorsMod.isTransientNetworkError(new Error("Network timeout")), true);
  });

  test("radar.checkDriveGroupHealth distinguishes deleted channel from transient network errors", async () => {
    const staleConfig = { chatId: "-100123456789", chatTitle: "Bansify Drive", accessHash: "55" };

    const missingClient = {
      getFullChat: async () => {
        throw { errorMessage: "CHANNEL_INVALID" };
      },
      call: async () => {
        throw { errorMessage: "CHANNEL_PRIVATE" };
      },
    };
    const missingRes = await radarMod.checkDriveGroupHealth(missingClient, staleConfig);
    assert.equal(missingRes.status, "missing");

    const leftClient = {
      getFullChat: async () => ({ title: "Bansify Drive", bio: "#BansifyDrive_v1", left: true }),
    };
    const leftRes = await radarMod.checkDriveGroupHealth(leftClient, staleConfig);
    assert.equal(leftRes.status, "missing");

    const networkClient = {
      getFullChat: async () => {
        throw new Error("Network timeout while connecting");
      },
      call: async () => {
        throw new Error("ETIMEDOUT");
      },
    };
    const networkRes = await radarMod.checkDriveGroupHealth(networkClient, staleConfig);
    assert.equal(networkRes.status, "transient_error");

    const validClient = {
      getFullChat: async () => ({ title: "Bansify Drive", bio: "ok #BansifyDrive_v1" }),
      resolvePeer: async () => ({ _: "inputPeerChannel", channelId: 123456789, accessHash: "99" }),
    };
    const validRes = await radarMod.checkDriveGroupHealth(validClient, staleConfig);
    assert.equal(validRes.status, "valid");
    assert.equal(validRes.config.accessHash, "99");
  });

  test("uploader.uploadFile fails before uploading bytes when group is deleted (no fake speed)", async () => {
    let uploadBytesCalled = 0;
    let sendMediaCalled = 0;
    const progressEvents = [];

    const deletedGroupClient = {
      isConnected: true,
      getFullChat: async () => {
        throw { errorMessage: "CHANNEL_INVALID" };
      },
      call: async () => {
        throw { errorMessage: "CHANNEL_INVALID" };
      },
      uploadFile: async ({ progressCallback, fileSize }) => {
        uploadBytesCalled++;
        progressCallback?.(fileSize, fileSize);
        return { _: "inputFile", id: 1 };
      },
      sendMedia: async () => {
        sendMediaCalled++;
        return { id: 10 };
      },
      sendText: async () => ({ id: 11 }),
    };

    clientMod.setClient(deletedGroupClient);
    const file = new File([new Uint8Array(1024 * 64)], "sample.bin");

    await assert.rejects(
      () =>
        uploaderMod.uploadFile(
          deletedGroupClient,
          { chatId: "-100111222333", chatTitle: "Bansify Drive", accessHash: "123" },
          1,
          file,
          (p) => progressEvents.push(p),
          "file-preflight-test"
        ),
      (err) => errorsMod.isDriveGroupMissingError(err)
    );

    assert.equal(uploadBytesCalled, 0, "must never upload temp chunks when target group is deleted");
    assert.equal(sendMediaCalled, 0);
    assert.equal(progressEvents.some((p) => (p.speedBps ?? 0) > 0 || p.uploadedBytes > 0), false);
    assert.equal(progressEvents.some((p) => p.status === "done"), false);
  });

  test("uploader.uploadFile aborts immediately without 10x retry if group is deleted mid-upload", async () => {
    let uploadAttempts = 0;
    let sendMediaAttempts = 0;
    const progressEvents = [];

    const midDeleteClient = {
      isConnected: true,
      getFullChat: async () => ({ title: "Bansify Drive", bio: "#BansifyDrive_v1" }),
      resolvePeer: async () => ({ _: "inputPeerChannel", channelId: 111222333, accessHash: "123" }),
      uploadFile: async ({ progressCallback, fileSize }) => {
        uploadAttempts++;
        progressCallback?.(fileSize, fileSize);
        return { _: "inputFile", id: 1 };
      },
      sendMedia: async () => {
        sendMediaAttempts++;
        throw { errorMessage: "CHANNEL_PRIVATE" };
      },
      sendText: async () => ({ id: 99 }),
    };

    clientMod.setClient(midDeleteClient);
    const file = new File([new Uint8Array(4096)], "mid-delete.bin");

    await assert.rejects(
      () =>
        uploaderMod.uploadFile(
          midDeleteClient,
          { chatId: "-100111222333", chatTitle: "Bansify Drive", accessHash: "123" },
          1,
          file,
          (p) => progressEvents.push(p),
          "file-mid-delete-test"
        ),
      (err) => err?.name === "DriveGroupMissingError" && errorsMod.isDriveGroupMissingError(err)
    );

    assert.equal(uploadAttempts, 1, "must not re-upload bytes 10 times on CHANNEL_PRIVATE");
    assert.equal(sendMediaAttempts, 1, "must fail fast on first sendMedia error");
    const last = progressEvents[progressEvents.length - 1];
    assert.equal(last.status, "error");
    assert.equal(last.uploadedBytes, 0);
    assert.equal(last.speedBps, 0);
  });

  test("driveRecovery recreates deleted group once for concurrent drops and completes upload", async () => {
    let createGroupCalls = 0;
    let currentChatId = "-100111";
    let currentTopics = [
      { id: 1, title: "General", iconColor: 0x6c63ff, date: 1, messageCount: 0 },
      { id: 45, title: "Photos", iconColor: 0x6c63ff, date: 1, messageCount: 0 },
    ];
    let nextTopicSeq = 200;
    const sentMediaToChats = [];
    const sentManifests = [];
    const mockClient = {
      isConnected: true,
      getFullChat: async (chatId) => {
        if (String(chatId) === "-100111") throw { errorMessage: "CHANNEL_INVALID" };
        return { title: "Bansify Drive", bio: "#BansifyDrive_v1" };
      },
      resolvePeer: async () => ({ _: "inputPeerChannel", channelId: 999, accessHash: "777" }),
      call: async () => {
        throw { errorMessage: "CHANNEL_INVALID" };
      },
      uploadFile: async ({ progressCallback, fileSize }) => {
        progressCallback?.(fileSize, fileSize);
        return { _: "inputFile", id: 1 };
      },
      sendMedia: async (chatId, _media, opts) => {
        if (String(chatId) === "-100111") throw { errorMessage: "CHANNEL_INVALID" };
        sentMediaToChats.push({ chatId: String(chatId), topicId: opts?.replyTo });
        return { id: Math.floor(Math.random() * 10000) + 10 };
      },
      sendText: async (chatId, text, opts) => {
        sentManifests.push({ chatId: String(chatId), topicId: opts?.replyTo, text });
        return { id: 9999 };
      },
    };
    clientMod.setClient(mockClient);

    const coordinator = recoveryMod.createDriveRecoveryCoordinator({
      ensureConnected: async () => true,
      clearCachedDriveConfig: () => {},
      checkDriveGroupHealth: async (_client, cfg) => {
        if (cfg.chatId === "-100111") return { status: "missing", reason: "CHANNEL_INVALID" };
        return { status: "valid", config: cfg };
      },
      scanForDriveGroup: async () => null,
      createDriveGroup: async () => {
        createGroupCalls++;
        await new Promise((r) => setTimeout(r, 15));
        return { chatId: "-100999", chatTitle: "Bansify Drive", accessHash: "777" };
      },
      ensureDriveForumEnabled: async () => {},
      getTopics: async () => [{ id: 1, title: "General", iconColor: 0x6c63ff, date: 1, messageCount: 0 }],
      createTopic: async (_c, _cfg, title) => ({
        id: nextTopicSeq++,
        title,
        iconColor: 0x6c63ff,
        date: 1,
        messageCount: 0,
      }),
    });

    const stateAccessor = {
      getConfig: () => ({ chatId: currentChatId, chatTitle: "Bansify Drive", accessHash: "1" }),
      getTopics: () => currentTopics,
      applyState: (cfg, tops) => {
        currentChatId = cfg.chatId;
        currentTopics = tops;
      },
    };

    const recoverDrive = async (client, failedConfig, topicTitle) =>
      coordinator.verifyOrRecover(client, stateAccessor, {
        failedChatId: failedConfig.chatId,
        requiredTopicTitle: topicTitle,
      });

    const resets = [];
    const staleConfig = { chatId: "-100111", chatTitle: "Bansify Drive", accessHash: "1" };
    const outcomes = await Promise.all(
      ["photo-1.jpg", "photo-2.jpg", "photo-3.jpg"].map((name, idx) =>
        recoveryMod.executeUploadWithRecovery({
          client: mockClient,
          config: staleConfig,
          topicId: 45,
          topicTitle: "Photos",
          file: new File([new Uint8Array(256)], name),
          fileId: `fid-${idx}`,
          onProgress: () => {},
          onResetForRecovery: () => resets.push(name),
          uploadFn: uploaderMod.uploadFile,
          recoverDrive,
        })
      )
    );

    assert.equal(createGroupCalls, 1, "concurrent uploads must share a single supergroup recreation");
    assert.equal(resets.length, 3);
    assert.equal(currentChatId, "-100999");

    const newPhotosTopic = currentTopics.find((t) => t.title === "Photos");
    assert.ok(newPhotosTopic, "new group must have Photos folder recreated");
    for (const outcome of outcomes) {
      assert.equal(outcome.recovered, true);
      assert.equal(outcome.config.chatId, "-100999");
      assert.equal(outcome.topicId, newPhotosTopic.id);
    }
    assert.equal(sentMediaToChats.length, 3);
    assert.ok(sentMediaToChats.every((m) => m.chatId === "-100999" && m.topicId === newPhotosTopic.id));
    assert.equal(sentManifests.length, 3);
  });

  test("verifyOrRecover preserves existing driveConfig on transient network errors", async () => {
    let config = { chatId: "-100111", chatTitle: "Bansify Drive", accessHash: "1" };
    let topics = [{ id: 1, title: "General", iconColor: 0x6c63ff, date: 1, messageCount: 0 }];
    let createdCount = 0;

    const coordinator = recoveryMod.createDriveRecoveryCoordinator({
      ensureConnected: async () => true,
      checkDriveGroupHealth: async () => ({ status: "transient_error", reason: "Network timeout" }),
      createDriveGroup: async () => {
        createdCount++;
        return { chatId: "-100888", chatTitle: "Bansify Drive", accessHash: "2" };
      },
    });

    const result = await coordinator.verifyOrRecover({}, {
      getConfig: () => config,
      getTopics: () => topics,
      applyState: (c, t) => {
        config = c;
        topics = t;
      },
    });

    assert.equal(result?.recovered, false);
    assert.equal(result?.config.chatId, "-100111");
    assert.equal(createdCount, 0);
  });
});
