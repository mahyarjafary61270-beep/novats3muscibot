// NOVA TeamSpeak Music Bot - shared helper for the C# plugins.
// The plugins talk to the Node.js panel ("bridge") over localhost HTTP.
// This file is compiled into both NovaResolver.dll and NovaCommands.dll.

using System;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using Newtonsoft.Json.Linq;
using TS3AudioBot;

namespace Nova
{
	internal static class Bridge
	{
		private static readonly HttpClient Http = new HttpClient
		{
			Timeout = TimeSpan.FromSeconds(150),
		};

		public static string BaseUrl
		{
			get
			{
				var url = Environment.GetEnvironmentVariable("NOVA_BRIDGE_URL");
				if (string.IsNullOrWhiteSpace(url))
					url = "http://127.0.0.1:3000/internal/ts3";
				return url.TrimEnd('/');
			}
		}

		public static string Token => Environment.GetEnvironmentVariable("NOVA_BRIDGE_TOKEN") ?? string.Empty;

		private static StringContent JsonContent(object body)
		{
			var json = body as string ?? Newtonsoft.Json.JsonConvert.SerializeObject(body ?? new { });
			return new StringContent(json, Encoding.UTF8, "application/json");
		}

		private static string ExtractError(string text, int status)
		{
			if (!string.IsNullOrWhiteSpace(text))
			{
				try
				{
					var tok = JToken.Parse(text);
					if (tok.Type == JTokenType.Object)
					{
						var err = (string)tok["error"] ?? (string)tok["message"];
						if (!string.IsNullOrWhiteSpace(err))
							return err;
					}
				}
				catch { /* not json */ }

				if (text.Length < 400)
					return text.Trim();
			}
			return "Bridge error (" + status + ")";
		}

		public static async Task<JToken> PostAsync(string path, object body, int timeoutMs = 24000)
		{
			using (var cts = new System.Threading.CancellationTokenSource(timeoutMs))
			using (var req = new HttpRequestMessage(HttpMethod.Post, BaseUrl + path))
			{
				req.Headers.TryAddWithoutValidation("x-nova-token", Token);
				req.Content = JsonContent(body);
				try
				{
					using (var res = await Http.SendAsync(req, cts.Token).ConfigureAwait(false))
					{
						var text = await res.Content.ReadAsStringAsync().ConfigureAwait(false);
						if (!res.IsSuccessStatusCode)
							throw new AudioBotException(ExtractError(text, (int)res.StatusCode));
						if (string.IsNullOrWhiteSpace(text))
							return new JObject();
						return JToken.Parse(text);
					}
				}
				catch (AudioBotException)
				{
					throw;
				}
				catch (OperationCanceledException)
				{
					throw new AudioBotException("پنل NOVA در زمان مقرر پاسخ نداد. دوباره تلاش کن.");
				}
				catch (Exception ex)
				{
					throw new AudioBotException("ارتباط با پنل NOVA برقرار نشد: " + ex.Message);
				}
			}
		}

		public static async Task<JToken> GetAsync(string path, int timeoutMs = 10000)
		{
			using (var cts = new System.Threading.CancellationTokenSource(timeoutMs))
			using (var req = new HttpRequestMessage(HttpMethod.Get, BaseUrl + path))
			{
				req.Headers.TryAddWithoutValidation("x-nova-token", Token);
				try
				{
					using (var res = await Http.SendAsync(req, cts.Token).ConfigureAwait(false))
					{
						var text = await res.Content.ReadAsStringAsync().ConfigureAwait(false);
						if (!res.IsSuccessStatusCode)
							throw new AudioBotException(ExtractError(text, (int)res.StatusCode));
						if (string.IsNullOrWhiteSpace(text))
							return new JObject();
						return JToken.Parse(text);
					}
				}
				catch (AudioBotException)
				{
					throw;
				}
				catch (Exception ex)
				{
					throw new AudioBotException("ارتباط با پنل NOVA برقرار نشد: " + ex.Message);
				}
			}
		}
	}

	internal static class ResourceIds
	{
		public static string Base64UrlEncode(string value)
		{
			return Convert.ToBase64String(Encoding.UTF8.GetBytes(value))
				.Replace('+', '-').Replace('/', '_').TrimEnd('=');
		}

		public static string Base64UrlDecode(string value)
		{
			var s = value.Replace('-', '+').Replace('_', '/');
			switch (s.Length % 4)
			{
			case 2: s += "=="; break;
			case 3: s += "="; break;
			}
			return Encoding.UTF8.GetString(Convert.FromBase64String(s));
		}

		/// <summary>Builds a resolver resource id from an URL ("u:&lt;base64url&gt;").</summary>
		public static string ForUrl(string url) => "u:" + Base64UrlEncode(url);

		public static string UrlFromId(string id)
		{
			if (string.IsNullOrEmpty(id))
				return null;
			if (id.StartsWith("u:", StringComparison.Ordinal))
			{
				try { return Base64UrlDecode(id.Substring(2)); }
				catch { return null; }
			}
			return null;
		}
	}
}
