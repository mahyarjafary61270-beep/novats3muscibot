// NOVA TeamSpeak Music Bot - chat command plugin for TS3AudioBot 0.12.
//
// Adds the Persian-friendly commands (!sc, !scs, !radio, !uid, !come, !queue)
// and replaces the built-in !play / !help with NOVA versions:
//   * !play <link>   plays any link; expands Spotify/YouTube/SoundCloud playlists
//   * !play <text>   NEVER searches - answers with a hint to use !sc
//   * !help          Persian command reference

using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using TS3AudioBot;
using TS3AudioBot.Audio;
using TS3AudioBot.CommandSystem;
using TS3AudioBot.Playlists;
using TS3AudioBot.Plugins;
using TS3AudioBot.ResourceFactories;
using TSLib.Full.Book;

namespace Nova
{
	public sealed class NovaCommands : IBotPlugin
	{
		private readonly CommandManager commandManager;
		private readonly ResourceResolver resourceResolver;
		private bool overridesInstalled;

		public NovaCommands(CommandManager commandManager, ResourceResolver resourceResolver)
		{
			this.commandManager = commandManager;
			this.resourceResolver = resourceResolver;
		}

		public void Initialize()
		{
			PrioritizeNovaResolver();
			InstallOverrides();
		}

		public void Dispose() { }

		// ------------------------------------------------------------------
		//  Resolver priority
		// ------------------------------------------------------------------

		// Built-in resolvers (Youtube, Soundcloud, ...) are registered before
		// plugins are loaded and claim links with MatchCertainty.Always as well.
		// ResourceResolver orders matches by certainty only (stable sort), so a
		// built-in resolver would win over NovaResolver. Move NovaResolver to the
		// front of both resolver lists so NOVA decides how every link is resolved.
		private void PrioritizeNovaResolver()
		{
			if (resourceResolver == null)
				return;
			try
			{
				MoveNovaToFront("resResolvers");
				MoveNovaToFront("listResolvers");
			}
			catch (Exception ex)
			{
				try { NLog.LogManager.GetLogger("Nova").Warn("Nova resolver reorder failed: " + ex); } catch { }
			}
		}

		private void MoveNovaToFront(string fieldName)
		{
			var flags = BindingFlags.Instance | BindingFlags.NonPublic;
			var field = typeof(ResourceResolver).GetField(fieldName, flags);
			if (field == null)
				return;
			var list = field.GetValue(resourceResolver) as IList;
			if (list == null)
				return;

			for (var i = 0; i < list.Count; i++)
			{
				var item = list[i];
				if (!IsNovaResolver(item))
					continue;
				if (i == 0)
					return;
				list.RemoveAt(i);
				list.Insert(0, item);
				return;
			}
		}

		private static bool IsNovaResolver(object item)
		{
			if (item == null)
				return false;
			var type = item.GetType();
			if (type.FullName == "Nova.NovaResolver" || type.Name == "NovaResolver")
				return true;
			var resolver = item as IResolver;
			return resolver != null && string.Equals(resolver.ResolverFor, "nova", StringComparison.OrdinalIgnoreCase);
		}

		// ------------------------------------------------------------------
		//  Built-in command replacement (!play / !help)
		// ------------------------------------------------------------------

		private void InstallOverrides()
		{
			if (overridesInstalled || commandManager == null)
				return;
			overridesInstalled = true;

			try
			{
				var flags = BindingFlags.Instance | BindingFlags.NonPublic;
				var field = typeof(CommandManager).GetField("baggedCommands", flags);
				if (field == null)
					return;
				var bags = field.GetValue(commandManager) as IEnumerable<ICommandBag>;
				if (bags == null)
					return;

				ICommandBag mainBag = null;
				foreach (var bag in bags.ToArray())
				{
					var names = new HashSet<string>(bag.BagCommands.Select(c => c.InvokeName));
					if (names.Contains("play") && names.Contains("bot use") && names.Contains("stop"))
					{
						mainBag = bag;
						break;
					}
				}
				if (mainBag == null)
					return;

				var combined = new List<BotCommand>();
				foreach (var command in mainBag.BagCommands)
				{
					if (command.InvokeName == "play")
						continue;
					if (command.InvokeName == "help" || command.InvokeName.StartsWith("help ", StringComparison.Ordinal))
						continue;
					combined.Add(command);
				}
				combined.AddRange(CommandManager.GetBotCommands(null, typeof(PlayHelpOverrides)));

				commandManager.UnregisterCollection(mainBag);
				commandManager.RegisterCollection(new NovaCommandBag(combined));
			}
			catch (Exception ex)
			{
				// Never break the bot because of an override issue: the built-in
				// commands (with the NovaResolver guard) still work.
				try { NLog.LogManager.GetLogger("Nova").Warn("Nova overrides failed: " + ex); } catch { }
			}
		}

		private sealed class NovaCommandBag : ICommandBag
		{
			public IReadOnlyCollection<BotCommand> BagCommands { get; }
			public IReadOnlyCollection<string> AdditionalRights { get; } = Array.Empty<string>();

			public NovaCommandBag(IReadOnlyCollection<BotCommand> commands)
			{
				BagCommands = commands;
			}
		}

		// ------------------------------------------------------------------
		//  !sc / !scs  (SoundCloud search)
		// ------------------------------------------------------------------

		[Command("sc")]
		[Usage("<عبارت>", "جستجو در ساندکلاد و پخش اولین نتیجه")]
		public static async Task<string> CommandSc(PlayManager playManager, InvokerData invoker, string query)
		{
			if (string.IsNullOrWhiteSpace(query))
				throw new CommandException("عبارت جستجو را بنویس؛ مثال: !sc rap fa");

			var json = await Bridge.PostAsync("/search", new JObject
			{
				["q"] = query.Trim(),
				["limit"] = 1,
			}, 45000).ConfigureAwait(false);

			var first = (json["results"] as JArray)?.FirstOrDefault();
			if (first == null)
				throw new CommandException("در ساندکلاد نتیجه‌ای برای «" + query.Trim() + "» پیدا نشد.");

			var id = Read(first, "id");
			var title = Read(first, "title") ?? "Track";
			var artist = Read(first, "artist") ?? "";
			if (string.IsNullOrEmpty(id))
				throw new CommandException("نتیجه ساندکلاد معتبر نبود.");

			var data = new Dictionary<string, string>();
			SetData(data, "url", Read(first, "url"));
			SetData(data, "artist", artist);
			SetData(data, "art", Read(first, "art"));
			SetData(data, "source", "soundcloud");

			await playManager.Play(invoker, new AudioResource(id, title, "nova", data)).ConfigureAwait(false);
			return "در حال پخش از ساندکلاد: " + title + (string.IsNullOrEmpty(artist) ? "" : " — " + artist);
		}

		[Command("scs")]
		[Usage("<عبارت>", "نمایش ۵ نتیجه برتر ساندکلاد")]
		public static async Task<string> CommandScs(string query)
		{
			if (string.IsNullOrWhiteSpace(query))
				throw new CommandException("عبارت جستجو را بنویس؛ مثال: !scs rap fa");

			var json = await Bridge.PostAsync("/search", new JObject
			{
				["q"] = query.Trim(),
				["limit"] = 5,
			}, 45000).ConfigureAwait(false);

			var results = json["results"] as JArray;
			if (results == null || results.Count == 0)
				throw new CommandException("در ساندکلاد نتیجه‌ای برای «" + query.Trim() + "» پیدا نشد.");

			var sb = new StringBuilder();
			sb.Append("نتیجه‌های ساندکلاد برای «").Append(query.Trim()).Append("»:").Append('\n');
			var i = 1;
			foreach (var it in results)
			{
				var title = Read(it, "title") ?? "Track";
				var artist = Read(it, "artist") ?? "";
				var url = Read(it, "url") ?? "";
				var dur = Read(it, "duration") ?? "0";
				sb.Append(i).Append(") ").Append(title);
				if (!string.IsNullOrEmpty(artist))
					sb.Append(" — ").Append(artist);
				sb.Append(" [").Append(FormatDuration(dur)).Append("]").Append('\n');
				if (!string.IsNullOrEmpty(url))
					sb.Append("   ").Append(url).Append('\n');
				i++;
			}
			sb.Append("برای پخش: !play <لینک> یا !sc <عبارت>");
			return sb.ToString();
		}

		// ------------------------------------------------------------------
		//  !radio
		// ------------------------------------------------------------------

		[Command("radio")]
		[Usage("", "نمایش لیست رادیوها")]
		public static async Task<string> CommandRadioList()
		{
			var json = await Bridge.GetAsync("/radio").ConfigureAwait(false);
			var stations = json["stations"] as JArray;
			if (stations == null || stations.Count == 0)
				return "هنوز رادیویی ثبت نشده است.";

			var sb = new StringBuilder();
			sb.Append("رادیوهای NOVA:").Append('\n');
			foreach (var st in stations)
			{
				var slug = Read(st, "slug") ?? "";
				var name = Read(st, "name") ?? slug;
				var label = Read(st, "label") ?? "";
				sb.Append("!radio ").Append(slug).Append(" — ").Append(name);
				if (!string.IsNullOrEmpty(label))
					sb.Append(" (").Append(label).Append(")");
				sb.Append('\n');
			}
			sb.Append("مثال: !radio rapfa");
			return sb.ToString();
		}

		[Command("radio")]
		[Usage("<نام رادیو>", "پخش رادیو؛ مثال: !radio rapfa")]
		public static async Task<string> CommandRadio(PlayManager playManager, InvokerData invoker, string name)
		{
			if (string.IsNullOrWhiteSpace(name))
				throw new CommandException("نام رادیو را مشخص کن. لیست رادیوها با !radio نمایش داده می‌شود.");

			var station = await Bridge.PostAsync("/radio", new JObject
			{
				["name"] = name.Trim(),
			}).ConfigureAwait(false);

			var slug = Read(station, "slug");
			var title = Read(station, "title") ?? Read(station, "name") ?? "Radio";
			var stream = Read(station, "stream");
			if (string.IsNullOrEmpty(slug) || string.IsNullOrEmpty(stream))
				throw new CommandException("رادیوی «" + name.Trim() + "» پیدا نشد. لیست رادیوها: !radio");

			var data = new Dictionary<string, string>();
			data["url"] = stream;
			data["source"] = "radio";
			SetData(data, "art", Read(station, "art"));
			SetData(data, "artist", Read(station, "label"));

			await playManager.Play(invoker, new AudioResource("radio:" + slug, title, "nova", data)).ConfigureAwait(false);
			return "در حال پخش رادیو: " + title;
		}

		// ------------------------------------------------------------------
		//  !uid / !come / !queue
		// ------------------------------------------------------------------

		[Command("uid")]
		[Usage("", "نمایش UID یونیک آیدی شما در TeamSpeak")]
		public static string CommandUid(ClientCall invoker)
		{
			if (invoker == null)
				return "UID فقط در چت سرور قابل دریافت است.";
			return "UID شما: " + invoker.ClientUid;
		}

		[Command("come")]
		[Usage("[رمز کانال]", "آوردن ربات به کانال شما (در صورت فعال بودن)")]
		public static async Task<string> CommandCome(Ts3Client ts3Client, ClientCall invoker, string password = null)
		{
			if (invoker == null)
				throw new CommandException("این دستور فقط در چت سرور کار می‌کند.");
			if (invoker.ChannelId == null)
				throw new CommandException("کانال شما مشخص نیست.");

			var check = await Bridge.PostAsync("/come", new JObject
			{
				["uid"] = invoker.ClientUid.ToString(),
			}).ConfigureAwait(false);

			var allow = check["allow"] != null && check["allow"].Type == JTokenType.Boolean && (bool)check["allow"];
			if (!allow)
			{
				var reason = Read(check, "reason");
				throw new CommandException(string.IsNullOrEmpty(reason) ? "استفاده از !come در حال حاضر فعال نیست." : reason);
			}

			await ts3Client.MoveTo(invoker.ChannelId.Value, password).ConfigureAwait(false);
			return "به کانال شما منتقل شدم.";
		}

		[Command("queue")]
		[Usage("", "نمایش آهنگ‌های بعدی صف پخش")]
		public static string CommandQueue(PlaylistManager playlistManager)
		{
			var list = playlistManager?.CurrentList;
			if (list == null || list.Items.Count == 0)
				return "صف پخش خالی است.";

			var index = playlistManager.Index;
			var upcoming = new List<PlaylistItem>();
			for (var i = index + 1; i < list.Items.Count && upcoming.Count < 10; i++)
				upcoming.Add(list.Items[i]);

			if (upcoming.Count == 0)
				return "آهنگ دیگری در صف پخش نیست.";

			var sb = new StringBuilder();
			sb.Append("آهنگ‌های بعدی صف پخش:").Append('\n');
			var n = 1;
			foreach (var it in upcoming)
			{
				var title = it.AudioResource?.ResourceTitle ?? "Track";
				var artist = it.AudioResource?.Get("artist");
				sb.Append(n).Append(") ").Append(title);
				if (!string.IsNullOrEmpty(artist))
					sb.Append(" — ").Append(artist);
				sb.Append('\n');
				n++;
			}
			return sb.ToString();
		}

		// ------------------------------------------------------------------
		//  Internal commands used by the NOVA web panel
		// ------------------------------------------------------------------

		[Command("novaplay", "_undocumented")]
		public static async Task CommandNovaPlay(PlayManager playManager, InvokerData invoker, string token)
		{
			var items = await FetchQueue(token).ConfigureAwait(false);
			if (items.Count == 0)
				throw new CommandException("لیست پخش خالی است.");
			await playManager.Play(invoker, items).ConfigureAwait(false);
		}

		[Command("novaqueue", "_undocumented")]
		public static async Task CommandNovaQueue(PlayManager playManager, InvokerData invoker, string token)
		{
			var items = await FetchQueue(token).ConfigureAwait(false);
			if (items.Count == 0)
				throw new CommandException("لیست پخش خالی است.");
			await playManager.Enqueue(invoker, items).ConfigureAwait(false);
		}

		[Command("novastatus", "_undocumented")]
		public static Dictionary<string, object> CommandNovaStatus(Ts3Client ts3Client, Connection book)
		{
			var result = new Dictionary<string, object>();
			try
			{
				var self = book?.Self();
				var channel = book?.CurrentChannel();
				result["connected"] = ts3Client != null && ts3Client.Connected;
				result["channelId"] = self != null ? (object)self.Channel.Value : 0;
				result["channelName"] = channel?.Name ?? "";
				result["botName"] = self?.Name ?? "";

				var listeners = new List<Dictionary<string, object>>();
				if (book != null && self != null && book.Clients != null)
				{
					foreach (var c in book.Clients.Values)
					{
						if (c == null || c.Channel.Value != self.Channel.Value)
							continue;
						if (!string.IsNullOrEmpty(self.Uid?.ToString()) && string.Equals(c.Uid?.ToString(), self.Uid?.ToString(), StringComparison.Ordinal))
							continue;
						var entry = new Dictionary<string, object>();
						entry["name"] = c.Name ?? "";
						entry["uid"] = c.Uid != null ? c.Uid.ToString() : "";
						listeners.Add(entry);
					}
				}
				result["listeners"] = listeners;
			}
			catch (Exception ex)
			{
				result["connected"] = false;
				result["error"] = ex.Message;
				result["listeners"] = new List<Dictionary<string, object>>();
			}
			return result;
		}

		private static async Task<List<PlaylistItem>> FetchQueue(string token)
		{
			var json = await Bridge.GetAsync("/queue/" + Uri.EscapeDataString(token ?? "")).ConfigureAwait(false);
			var items = new List<PlaylistItem>();
			var arr = json["items"] as JArray;
			if (arr == null)
				return items;

			foreach (var it in arr)
			{
				var id = Read(it, "id");
				if (string.IsNullOrEmpty(id))
					continue;
				var title = Read(it, "title") ?? "Track";
				var data = new Dictionary<string, string>();
				SetData(data, "url", Read(it, "url"));
				SetData(data, "artist", Read(it, "artist"));
				SetData(data, "art", Read(it, "art"));
				SetData(data, "source", Read(it, "source"));
				items.Add(new PlaylistItem(new AudioResource(id, title, "nova", data)));
			}
			return items;
		}

		private static string Read(JToken token, string key)
		{
			if (token == null)
				return null;
			var value = token[key];
			if (value == null || value.Type == JTokenType.Null || value.Type == JTokenType.Undefined)
				return null;
			return value.ToString();
		}

		private static void SetData(Dictionary<string, string> data, string key, string value)
		{
			if (!string.IsNullOrEmpty(value))
				data[key] = value;
		}

		private static string FormatDuration(string raw)
		{
			int total;
			if (!int.TryParse(raw, out total) || total <= 0)
				return "0:00";
			var m = total / 60;
			var s = total % 60;
			return m + ":" + s.ToString("00");
		}
	}

	/// <summary>
	/// Replacement implementations for the built-in "play" and "help" commands.
	/// They are registered from <see cref="NovaCommands.Initialize"/> after the
	/// original MainCommands bag gets unloaded.
	/// </summary>
	public static class PlayHelpOverrides
	{
		[Command("play")]
		public static async Task Play(PlayManager playManager, Player playerConnection, InvokerData invoker)
		{
			if (!playManager.IsPlaying)
				await playManager.Play(invoker).ConfigureAwait(false);
			else
				playerConnection.Paused = false;
		}

		[Command("play")]
		[Usage("<لینک>", "پخش هر لینک: ساندکلاد، یوتیوب، اسپاتیفای (تک‌آهنگ/آلبوم/پلی‌لیست)، رادیو یا لینک مستقیم")]
		public static async Task Play(PlayManager playManager, InvokerData invoker, string url, params string[] attributes)
		{
			var target = (url ?? "").Trim();
			if (!LooksLikeLink(target))
			{
				throw new CommandException(
					"دستور !play فقط لینک قبول می‌کند و با نام آهنگ جستجو نمی‌کند. برای جستجو از !sc <عبارت> استفاده کن؛ مثال: !sc " + FullText(target, attributes));
			}

			if (IsPlaylistLink(target))
			{
				JToken res = null;
				try
				{
					res = await Bridge.PostAsync("/playlist", new JObject
					{
						["url"] = target,
					}, 115000).ConfigureAwait(false);
				}
				catch (AudioBotException)
				{
					res = null; // fall back to single-track resolution below
				}

				if (res != null && res["items"] is JArray arr && arr.Count > 0)
				{
					var items = new List<PlaylistItem>();
					foreach (var it in arr)
					{
						var id = Read(it, "id");
						if (string.IsNullOrEmpty(id))
							continue;
						var title = Read(it, "title") ?? "Track";
						var data = new Dictionary<string, string>();
						SetData(data, "url", Read(it, "url"));
						SetData(data, "artist", Read(it, "artist"));
						SetData(data, "art", Read(it, "art"));
						SetData(data, "source", Read(it, "source"));
						items.Add(new PlaylistItem(new AudioResource(id, title, "nova", data)));
					}
					if (items.Count > 0)
					{
						await playManager.Play(invoker, items).ConfigureAwait(false);
						return;
					}
				}
			}

			await playManager.Play(invoker, target, meta: PlayManager.ParseAttributes(attributes)).ConfigureAwait(false);
		}

		[Command("help")]
		public static string Help()
		{
			var sb = new StringBuilder();
			sb.Append("راهنمای ربات NOVA").Append('\n');
			sb.Append("پخش و جستجو:").Append('\n');
			sb.Append("!sc <عبارت> — جستجو در ساندکلاد و پخش اولین نتیجه").Append('\n');
			sb.Append("!scs <عبارت> — نمایش ۵ نتیجه برتر ساندکلاد").Append('\n');
			sb.Append("!play <لینک> — پخش لینک (ساندکلاد، یوتیوب، اسپاتیفای، رادیو یا لینک مستقیم)").Append('\n');
			sb.Append("!radio — لیست رادیوها | !radio <نام> — پخش رادیو؛ مثال: !radio rapfa").Append('\n');
			sb.Append("کنترل پخش:").Append('\n');
			sb.Append("!pause — توقف/ادامه | !play — ادامه پخش | !stop — توقف کامل").Append('\n');
			sb.Append("!next — آهنگ بعدی | !previous — آهنگ قبلی").Append('\n');
			sb.Append("!volume <0-100> — تنظیم صدا | !seek <ثانیه> — جابه‌جایی در آهنگ").Append('\n');
			sb.Append("!random on/off — پخش تصادفی | !repeat off/one/all — حالت تکرار").Append('\n');
			sb.Append("!queue — آهنگ‌های بعدی | !song — آهنگ در حال پخش").Append('\n');
			sb.Append("سایر:").Append('\n');
			sb.Append("!uid — نمایش UID شما | !come — آوردن ربات به کانال شما").Append('\n');
			return sb.ToString();
		}

		private static bool LooksLikeLink(string value)
		{
			if (string.IsNullOrEmpty(value))
				return false;
			if (value.StartsWith("spotify:", StringComparison.OrdinalIgnoreCase))
				return true;
			Uri uri;
			if (!Uri.TryCreate(value, UriKind.Absolute, out uri))
				return false;
			return uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps;
		}

		private static bool IsPlaylistLink(string value)
		{
			var lower = value.ToLowerInvariant();
			return lower.Contains("/playlist/") || lower.Contains("/album/") || lower.Contains("/sets/")
				|| lower.Contains("list=") || lower.StartsWith("spotify:playlist:") || lower.StartsWith("spotify:album:");
		}

		private static string FullText(string first, string[] rest)
		{
			if (rest == null || rest.Length == 0)
				return first ?? "";
			return (first + " " + string.Join(" ", rest)).Trim();
		}

		private static string Read(JToken token, string key)
		{
			if (token == null)
				return null;
			var value = token[key];
			if (value == null || value.Type == JTokenType.Null || value.Type == JTokenType.Undefined)
				return null;
			return value.ToString();
		}

		private static void SetData(Dictionary<string, string> data, string key, string value)
		{
			if (!string.IsNullOrEmpty(value))
				data[key] = value;
		}
	}
}
