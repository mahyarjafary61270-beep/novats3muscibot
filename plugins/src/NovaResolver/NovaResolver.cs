// NOVA TeamSpeak Music Bot - resource resolver plugin for TS3AudioBot 0.12.
//
// Every link that reaches the bot (!play <link>, !sc, !radio, queue items, ...)
// is resolved through the NOVA panel bridge, which does the actual work:
// SoundCloud / YouTube via yt-dlp, Spotify via public embed or official API,
// radiox stations via its public API, and direct streams by pass-through.
//
// Plain text that is not a link never triggers a search here: it returns a
// friendly message telling the user to use !sc instead.

using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using TS3AudioBot;
using TS3AudioBot.ResourceFactories;
using TS3AudioBot.Playlists;

namespace Nova
{
	public sealed class NovaResolver : IResourceResolver, IPlaylistResolver
	{
		public string ResolverFor => "nova";

		public void Dispose() { }

		public MatchCertainty MatchResource(ResolveContext ctx, string uri)
		{
			// Claim every link (and every non-link text so we can explain that
			// !play never searches). Built-in resolvers that are registered
			// before this plugin are still tried first by TS3AudioBot.
			return string.IsNullOrWhiteSpace(uri) ? MatchCertainty.Never : MatchCertainty.Always;
		}

		public async Task<PlayResource> GetResource(ResolveContext ctx, string uri)
		{
			if (!IsLink(uri))
				throw new AudioBotException(PlainTextHint);

			var json = await ResolveCachedAsync(ResourceIds.ForUrl(uri)).ConfigureAwait(false);
			return ToPlayResource(json, null);
		}

		public async Task<PlayResource> GetResourceById(ResolveContext ctx, AudioResource resource)
		{
			if (resource == null || string.IsNullOrWhiteSpace(resource.ResourceId))
				throw new AudioBotException("شناسه آهنگ نامعتبر است.");

			var json = await ResolveCachedAsync(resource.ResourceId).ConfigureAwait(false);
			return ToPlayResource(json, resource);
		}

		// TS3AudioBot resolves a freshly chosen track twice in a row: first via
		// GetResource(link) and moments later via GetResourceById() when the
		// audio player actually starts the queue item. Remember the last few
		// seconds of /resolve answers so yt-dlp / the panel are not asked to do
		// the same work twice. Failed lookups are never cached.
		private static readonly ConcurrentDictionary<string, Tuple<DateTime, Task<JToken>>> ResolveCache =
			new ConcurrentDictionary<string, Tuple<DateTime, Task<JToken>>>(StringComparer.Ordinal);

		private const double ResolveCacheSeconds = 25;

		private static async Task<JToken> ResolveCachedAsync(string resourceId)
		{
			var now = DateTime.UtcNow;
			Tuple<DateTime, Task<JToken>> cached;
			if (ResolveCache.TryGetValue(resourceId, out cached))
			{
				if ((now - cached.Item1).TotalSeconds < ResolveCacheSeconds)
				{
					try
					{
						return await cached.Item2.ConfigureAwait(false);
					}
					catch
					{
						Tuple<DateTime, Task<JToken>> ignored;
						ResolveCache.TryRemove(resourceId, out ignored);
					}
				}
				else
				{
					Tuple<DateTime, Task<JToken>> ignored;
					ResolveCache.TryRemove(resourceId, out ignored);
				}
			}

			PruneResolveCache(now);

			var lookup = Bridge.PostAsync("/resolve", new JObject
			{
				["id"] = resourceId,
			}, 125000);
			ResolveCache[resourceId] = Tuple.Create(DateTime.UtcNow, lookup);

			try
			{
				return await lookup.ConfigureAwait(false);
			}
			catch
			{
				Tuple<DateTime, Task<JToken>> ignored;
				ResolveCache.TryRemove(resourceId, out ignored);
				throw;
			}
		}

		private static void PruneResolveCache(DateTime now)
		{
			if (ResolveCache.Count < 300)
				return;
			foreach (var kv in ResolveCache)
			{
				if ((now - kv.Value.Item1).TotalSeconds >= ResolveCacheSeconds)
				{
					Tuple<DateTime, Task<JToken>> ignored;
					ResolveCache.TryRemove(kv.Key, out ignored);
				}
			}
		}

		public string RestoreLink(ResolveContext ctx, AudioResource resource)
		{
			if (resource == null)
				return null;

			var url = resource.Get("url");
			if (!string.IsNullOrWhiteSpace(url))
				return url;

			if (resource.ResourceId != null && resource.ResourceId.StartsWith("u:", StringComparison.Ordinal))
				return ResourceIds.UrlFromId(resource.ResourceId);

			if (resource.ResourceId != null && resource.ResourceId.StartsWith("radio:", StringComparison.Ordinal))
				return "https://stream.radiox.pro/listen/" + resource.ResourceId.Substring(6) + "/radio.mp3";

			return null;
		}

		public MatchCertainty MatchPlaylist(ResolveContext ctx, string uri)
		{
			if (string.IsNullOrWhiteSpace(uri) || !IsLink(uri))
				return MatchCertainty.Never;

			var lower = uri.ToLowerInvariant();
			if (lower.Contains("/playlist/") || lower.Contains("/album/") || lower.Contains("/sets/")
				|| lower.Contains("list=") || lower.StartsWith("spotify:playlist:") || lower.StartsWith("spotify:album:"))
				return MatchCertainty.Always;

			return MatchCertainty.Never;
		}

		public async Task<Playlist> GetPlaylist(ResolveContext ctx, string url)
		{
			var json = await Bridge.PostAsync("/playlist", new JObject
			{
				["url"] = url,
			}, 115000).ConfigureAwait(false);

			var playlist = new Playlist();
			playlist.SetTitle(Text(json["title"], "Playlist"));
			if (json["items"] is JArray items)
			{
				foreach (var it in items)
				{
					var id = Text(it["id"], null);
					if (string.IsNullOrEmpty(id))
						continue;
					var title = Text(it["title"], "Track");
					playlist.Add(new PlaylistItem(new AudioResource(id, title, "nova", MetaData(it))));
				}
			}
			return playlist;
		}

		private static PlayResource ToPlayResource(JToken json, AudioResource requested)
		{
			var id = Text(json["id"], requested?.ResourceId);
			var title = Text(json["title"], requested?.ResourceTitle ?? "Nova");
			var artist = Text(json["artist"], "");
			var url = Text(json["url"], requested?.Get("url"));
			var playUri = Text(json["playUri"], null);

			if (string.IsNullOrWhiteSpace(playUri))
				throw new AudioBotException("پخش‌کننده نتوانست لینک پخش را آماده کند.");

			var data = MetaData(json);
			if (requested != null && requested.AdditionalData != null)
			{
				foreach (var kv in requested.AdditionalData)
					data[kv.Key] = kv.Value;
			}
			if (!string.IsNullOrWhiteSpace(url))
				data["url"] = url;

			var audio = new AudioResource(id, title, "nova", data);
			var info = new SongInfo
			{
				Title = title,
				Artist = artist,
				Track = title,
			};

			var dur = AsDouble(json["duration"]);
			if (dur > 0)
				info.Length = TimeSpan.FromSeconds(dur);

			return new PlayResource(playUri, audio, null, info);
		}

		internal static Dictionary<string, string> MetaData(JToken it)
		{
			var data = new Dictionary<string, string>();
			Set(data, "url", Text(it["url"], null));
			Set(data, "source", Text(it["source"], ""));
			Set(data, "artist", Text(it["artist"], ""));
			Set(data, "art", Text(it["art"], ""));
			var dur = AsDouble(it["duration"]);
			if (dur > 0)
				data["duration"] = ((int)Math.Round(dur)).ToString();
			return data;
		}

		private static void Set(Dictionary<string, string> d, string key, string value)
		{
			if (!string.IsNullOrEmpty(value))
				d[key] = value;
		}

		internal static string Text(JToken token, string fallback)
		{
			if (token == null || token.Type == JTokenType.Null || token.Type == JTokenType.Undefined)
				return fallback;
			var s = token.ToString();
			return string.IsNullOrWhiteSpace(s) ? fallback : s;
		}

		internal static double AsDouble(JToken token)
		{
			if (token == null || token.Type == JTokenType.Null || token.Type == JTokenType.Undefined)
				return 0;
			double d;
			if (double.TryParse(token.ToString(), System.Globalization.NumberStyles.Float,
				System.Globalization.CultureInfo.InvariantCulture, out d))
				return d;
			return 0;
		}

		private static bool IsLink(string text)
		{
			if (string.IsNullOrWhiteSpace(text))
				return false;
			var t = text.Trim();
			if (t.StartsWith("spotify:", StringComparison.OrdinalIgnoreCase))
				return true;
			Uri uri;
			if (!Uri.TryCreate(t, UriKind.Absolute, out uri))
				return false;
			return uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps;
		}

		private const string PlainTextHint =
			"برای پخش با نام آهنگ از دستور !sc <عبارت> استفاده کن. دستور !play فقط لینک می‌گیرد (ساندکلاد، یوتیوب، اسپاتیفای، رادیو یا لینک مستقیم).";
	}
}
