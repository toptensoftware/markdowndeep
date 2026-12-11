using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using NUnit.Framework;
using MarkdownDeep;
using System.Reflection;

namespace MarkdownDeepTests
{
	[TestFixture]
	class SafeModeTests
	{
		public static IEnumerable<TestCaseData> GetTests()
		{
			return Utils.GetTests("safemode");
		}


		[Test, TestCaseSource("GetTests")]
		public void Test(string resourceName)
		{
			Utils.RunResourceTest(resourceName);
		}

		[Test, TestCaseSource("GetTests")]
		public void Test_js(string resourceName)
		{
			Utils.RunResourceTestJS(resourceName);
		}

		static string TransformSafe(string input)
		{
			var md = new MarkdownDeep.Markdown();
			md.SafeMode = true;
			md.ExtraMode = true;
			return md.Transform(input);
		}

		// Markdown enabled html tags (markdown="1" etc...) must still be checked in safe mode
		[TestCase("<div markdown=\"1\" autofocus tabindex=\"0\" onfocus=\"alert(document.domain)\">x</div>")]
		[TestCase("<iframe markdown=\"1\" src=\"javascript:alert(document.domain)\"></iframe>")]
		[TestCase("<script markdown=\"span\">alert(document.domain)</script>")]
		[TestCase("<script markdown=\"span\">\nalert(document.domain)\n</script>")]
		[TestCase("<script markdown=\"block\">alert(document.domain)</script>")]
		[TestCase("<script markdown=\"deep\">alert(document.domain)</script>")]
		[TestCase("<script markdown=\"off\">alert(document.domain)</script>")]
		[TestCase("<div markdown=\"deep\">\n<script>alert(document.domain)</script>\n</div>")]
		public void MarkdownInHtmlIsSanitized(string input)
		{
			string output = TransformSafe(input);
			Assert.IsFalse(output.Contains("<div"), output);
			Assert.IsFalse(output.Contains("<iframe"), output);
			Assert.IsFalse(output.Contains("<script"), output);
		}

		[TestCase("[click](javascript:alert(document.domain))")]
		[TestCase("[click][r]\n\n[r]: javascript:alert(document.domain)")]
		[TestCase("[click](JaVaScRiPt:alert(document.domain))")]
		[TestCase("[click](&#106;avascript:alert(document.domain))")]
		[TestCase("[click](javascript&#58;alert(document.domain))")]
		[TestCase("[click](data:text/html,<script>alert(1)</script>)")]
		[TestCase("![img](javascript:alert(document.domain))")]
		public void UnsafeLinkUrlsAreRemoved(string input)
		{
			string output = TransformSafe(input);
			Assert.IsFalse(output.ToLowerInvariant().Contains("javascript"), output);
			Assert.IsFalse(output.Contains("&#"), output);
			Assert.IsFalse(output.Contains("data:"), output);
		}

		[TestCase("[x](http://example.com)", "href=\"http://example.com\"")]
		[TestCase("[x](https://example.com)", "href=\"https://example.com\"")]
		[TestCase("[x](/relative/a:b)", "href=\"/relative/a:b\"")]
		[TestCase("[x](page.html#a:b)", "href=\"page.html#a:b\"")]
		[TestCase("[x](#anchor)", "href=\"#anchor\"")]
		public void SafeLinkUrlsAreAllowed(string input, string expected)
		{
			StringAssert.Contains(expected, TransformSafe(input));
		}

		[Test]
		public void DuplicateAttributesDontThrow()
		{
			Assert.DoesNotThrow(() => TransformSafe("<a href=\"a\" href=\"b\">x</a>"));
			Assert.DoesNotThrow(() => TransformSafe("<p title=\"a\" title=\"b\">x</p>"));
		}

	}
}
